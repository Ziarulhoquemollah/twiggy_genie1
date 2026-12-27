import { Router } from 'express';
import { z } from 'zod';
import { runGenieStream, type GenieConversationState } from '@twiggy/genie-agent';
import { config } from '../config.js';
import { prisma } from '../db.js';
import { AppError } from '../errors.js';
import { requireAuth } from '../middleware/auth.js';
import { getUserPreferences } from '../services/preferenceService.js';

export const genieRouter = Router();

genieRouter.use(requireAuth);

const ChatRequestSchema = z.object({
  message: z.string().trim().min(1).max(1500),
  conversationId: z.string().optional(),
  mode: z.enum(['auto', 'llm', 'local']).optional(),
});

genieRouter.get('/conversations', async (req, res, next) => {
  try {
    const conversations = await prisma.conversation.findMany({
      where: { userId: req.user!.id },
      orderBy: { updatedAt: 'desc' },
      take: 30,
      include: {
        messages: {
          orderBy: { createdAt: 'desc' },
          take: 1,
        },
      },
    });
    res.json({ conversations });
  } catch (err) {
    next(err);
  }
});

genieRouter.get('/conversations/:id', async (req, res, next) => {
  try {
    const conversation = await prisma.conversation.findFirst({
      where: { id: req.params.id, userId: req.user!.id },
      include: { messages: { orderBy: { createdAt: 'asc' } } },
    });
    if (!conversation) {
      throw new AppError(404, 'CONVERSATION_NOT_FOUND', 'Conversation not found.');
    }
    res.json({ conversation });
  } catch (err) {
    next(err);
  }
});

genieRouter.delete('/conversations/:id', async (req, res, next) => {
  try {
    const deleted = await prisma.conversation.deleteMany({
      where: { id: req.params.id, userId: req.user!.id },
    });
    if (deleted.count === 0) {
      throw new AppError(404, 'CONVERSATION_NOT_FOUND', 'Conversation not found.');
    }
    res.json({ deleted: true });
  } catch (err) {
    next(err);
  }
});

/**
 * Streaming SSE Genie AI chat endpoint.
 * Calls the real authenticated MCP server (/mcp) using the caller's Bearer token!
 */
genieRouter.post('/chat', async (req, res, next) => {
  try {
    const parsed = ChatRequestSchema.parse(req.body);
    const user = req.user!;

    let conversation = parsed.conversationId
      ? await prisma.conversation.findFirst({
          where: { id: parsed.conversationId, userId: user.id },
          include: { messages: { orderBy: { createdAt: 'asc' }, take: 20 } },
        })
      : null;

    if (!conversation) {
      conversation = await prisma.conversation.create({
        data: {
          userId: user.id,
          title: parsed.message.slice(0, 48),
          state: {},
        },
        include: { messages: true },
      });
    }

    await prisma.message.create({
      data: {
        conversationId: conversation.id,
        role: 'user',
        content: parsed.message,
      },
    });

    const preferences = await getUserPreferences(user);
    const history = conversation.messages
      .filter((m) => m.role === 'user' || m.role === 'assistant')
      .map((m) => ({
        role: m.role as 'user' | 'assistant',
        content: m.content,
      }));

    const acceptStream = req.query.stream !== 'false' && (req.headers.accept ?? '').includes('text/event-stream');

    const baseUrl = process.env.VERCEL_URL
      ? `https://${process.env.VERCEL_URL}/mcp`
      : `${req.protocol}://${req.get('host')}/mcp`;
    const stream = runGenieStream({
      user: {
        id: user.id,
        name: user.name,
        city: user.city,
        address: user.address,
        diet: user.diet,
        allergens: user.allergens,
        budget: user.budget,
        preferences,
      },
      message: parsed.message,
      history,
      state: (conversation.state ?? {}) as GenieConversationState,
      mcpUrl: config.mcpServerUrl || baseUrl,
      bearerToken: req.bearerToken!,
      mode: parsed.mode ?? config.genieMode,
      openaiApiKey: config.openaiApiKey,
      openaiBaseUrl: config.openaiBaseUrl,
      openaiModel: config.openaiModel,
    });

    if (acceptStream) {
      res.setHeader('Content-Type', 'text/event-stream');
      res.setHeader('Cache-Control', 'no-cache, no-transform');
      res.setHeader('Connection', 'keep-alive');
      res.flushHeaders();

      res.write(`data: ${JSON.stringify({ type: 'meta', conversationId: conversation.id })}\n\n`);

      for await (const event of stream) {
        res.write(`data: ${JSON.stringify(event)}\n\n`);
        if (event.type === 'done') {
          await prisma.$transaction([
            prisma.message.create({
              data: {
                conversationId: conversation.id,
                role: 'assistant',
                content: event.reply,
                toolCalls: event.toolCalls as unknown as object,
                metadata: {
                  modeUsed: event.modeUsed,
                  latencyMs: event.latencyMs,
                  estimatedCostUsd: event.estimatedCostUsd,
                  asksClarification: event.asksClarification,
                  confirmationPlaced: event.confirmationPlaced,
                  promptInjectionIgnored: event.promptInjectionIgnored,
                },
              },
            }),
            prisma.conversation.update({
              where: { id: conversation.id },
              data: { state: event.state as unknown as object, updatedAt: new Date() },
            }),
          ]);
        }
      }
      res.end();
      return;
    }

    // Non-streaming JSON mode (great for automated API clients / eval script)
    let donePayload = null;
    for await (const event of stream) {
      if (event.type === 'done') {
        donePayload = event;
      }
    }

    if (donePayload) {
      await prisma.$transaction([
        prisma.message.create({
          data: {
            conversationId: conversation.id,
            role: 'assistant',
            content: donePayload.reply,
            toolCalls: donePayload.toolCalls as unknown as object,
            metadata: {
              modeUsed: donePayload.modeUsed,
              latencyMs: donePayload.latencyMs,
              estimatedCostUsd: donePayload.estimatedCostUsd,
              asksClarification: donePayload.asksClarification,
              confirmationPlaced: donePayload.confirmationPlaced,
              promptInjectionIgnored: donePayload.promptInjectionIgnored,
            },
          },
        }),
        prisma.conversation.update({
          where: { id: conversation.id },
          data: { state: donePayload.state as unknown as object, updatedAt: new Date() },
        }),
      ]);
    }

    res.json({
      conversationId: conversation.id,
      ...(donePayload ?? { reply: 'Unable to process request.' }),
    });
  } catch (err) {
    next(err);
  }
});
