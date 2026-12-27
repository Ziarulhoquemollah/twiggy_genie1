import type { Request, Response } from 'express';
import { StreamableHTTPServerTransport } from '@modelcontextprotocol/sdk/server/streamableHttp.js';
import { resolveBearerUser } from '../auth/tokens.js';
import { AppError } from '../errors.js';
import { createTwiggyMcpServer } from './serverFactory.js';

/**
 * Stateless Streamable HTTP MCP handler for POST /mcp.
 * - Authenticates every request with Authorization: Bearer <token>
 * - Instantiates a fresh user-scoped McpServer + StreamableHTTPServerTransport per request
 *   so there is zero cross-user state leakage and full compatibility with Claude Desktop,
 *   Cursor, MCP Inspector, and automated HTTP evaluators.
 */
export async function handleMcpRequest(req: Request, res: Response): Promise<void> {
  const authHeader = req.headers.authorization;
  if (!authHeader || !authHeader.toLowerCase().startsWith('bearer ')) {
    res.status(401).json({
      jsonrpc: '2.0',
      error: {
        code: -32001,
        message: 'Unauthorized: Authorization Bearer token is required for MCP access.',
      },
      id: null,
    });
    return;
  }

  const rawToken = authHeader.slice(7).trim();
  let user;
  try {
    user = await resolveBearerUser(rawToken);
  } catch (err) {
    const message = err instanceof AppError ? err.message : 'Invalid bearer token.';
    res.status(401).json({
      jsonrpc: '2.0',
      error: { code: -32001, message },
      id: null,
    });
    return;
  }

  if (req.method === 'GET' || req.method === 'DELETE') {
    res.status(405).json({
      jsonrpc: '2.0',
      error: {
        code: -32000,
        message: 'Method not allowed in stateless Streamable HTTP mode. Use POST /mcp.',
      },
      id: null,
    });
    return;
  }

  const server = createTwiggyMcpServer(user);
  const transport = new StreamableHTTPServerTransport({
    sessionIdGenerator: undefined,
    enableJsonResponse: true,
  });

  res.on('close', () => {
    void transport.close();
    void server.close();
  });

  try {
    await server.connect(transport);
    await transport.handleRequest(req, res, req.body);
  } catch (err) {
    console.error('[mcp-handler]', err);
    if (!res.headersSent) {
      res.status(500).json({
        jsonrpc: '2.0',
        error: {
          code: -32603,
          message: 'Internal MCP server error.',
        },
        id: null,
      });
    }
  }
}
