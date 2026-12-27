import OpenAI from 'openai';
import {
  HIGH_VALUE_CONFIRMATION_THRESHOLD,
  detectAndSanitizeUntrustedText,
  isDishAllowedForDiet,
  normalizeAllergenList,
} from '@twiggy/shared';
import { parseUserIntent } from './intentParser.js';
import { TwiggyMcpClient, type ToolCallTrace } from './mcpClient.js';
import { buildGenieSystemPrompt, type GenieUserContext } from './prompts.js';

export interface GenieConversationState {
  lastRestaurantId?: string;
  lastRestaurantName?: string;
  lastDishIds?: string[];
  pendingConfirmationId?: string;
  pendingTotal?: number;
  pendingRequiresHighValue?: boolean;
  awaitingHighValueConfirm?: boolean;
  lastOrderId?: string;
}

export interface GenieHistoryMessage {
  role: 'user' | 'assistant';
  content: string;
}

export interface GenieRunInput {
  user: GenieUserContext;
  message: string;
  history: GenieHistoryMessage[];
  state: GenieConversationState;
  mcpUrl: string;
  bearerToken: string;
  mode?: 'auto' | 'llm' | 'local';
  openaiApiKey?: string;
  openaiBaseUrl?: string;
  openaiModel?: string;
}

export type GenieStreamEvent =
  | { type: 'status'; message: string }
  | { type: 'tool_call'; tool: string; args: Record<string, unknown> }
  | { type: 'tool_result'; tool: string; isError: boolean; latencyMs: number; summary: unknown }
  | { type: 'token'; delta: string }
  | { type: 'recommendations'; dishes: Array<Record<string, unknown>> }
  | { type: 'cart'; cart: Record<string, unknown> }
  | { type: 'preview'; preview: Record<string, unknown> }
  | {
      type: 'done';
      reply: string;
      state: GenieConversationState;
      toolCalls: ToolCallTrace[];
      modeUsed: 'llm' | 'local';
      latencyMs: number;
      estimatedCostUsd: number;
      asksClarification: boolean;
      confirmationPlaced: boolean;
      promptInjectionIgnored: boolean;
    };

const OPENAI_TOOLS: OpenAI.Chat.Completions.ChatCompletionTool[] = [
  {
    type: 'function',
    function: {
      name: 'search_restaurants',
      description: 'Search open restaurants and safe dishes matching city, cuisine, diet, allergens, budget, rating, ETA, and spice level.',
      parameters: {
        type: 'object',
        properties: {
          city: { type: 'string' },
          cuisine: { type: 'string' },
          query: { type: 'string' },
          diet: { type: 'string' },
          budget: { type: 'number' },
          minimum_rating: { type: 'number' },
          maximum_eta: { type: 'number' },
          spice_level: { type: 'number' },
          max_spice_level: { type: 'number' },
          limit: { type: 'number' },
        },
      },
    },
  },
  {
    type: 'function',
    function: {
      name: 'get_menu',
      description: 'Retrieve full menu and safety flags for a restaurant ID (e.g. R001).',
      parameters: {
        type: 'object',
        properties: { restaurant_id: { type: 'string' } },
        required: ['restaurant_id'],
      },
    },
  },
  {
    type: 'function',
    function: {
      name: 'add_to_cart',
      description: 'Add a dish to the authenticated user cart with strict server-side diet/allergen/open checks.',
      parameters: {
        type: 'object',
        properties: {
          dish_id: { type: 'string' },
          quantity: { type: 'number' },
          replace_cart: { type: 'boolean' },
        },
        required: ['dish_id'],
      },
    },
  },
  {
    type: 'function',
    function: {
      name: 'view_cart',
      description: 'View current authenticated user cart.',
      parameters: { type: 'object', properties: {} },
    },
  },
  {
    type: 'function',
    function: {
      name: 'preview_order',
      description: 'Preview order and obtain a cryptographically secure confirmation_id. Always call before place_order.',
      parameters: { type: 'object', properties: {} },
    },
  },
  {
    type: 'function',
    function: {
      name: 'place_order',
      description: 'Place an order ONLY after explicit user confirmation using confirmation_id from preview_order.',
      parameters: {
        type: 'object',
        properties: {
          confirmation_id: { type: 'string' },
          confirm_high_value: { type: 'boolean' },
        },
        required: ['confirmation_id'],
      },
    },
  },
  {
    type: 'function',
    function: {
      name: 'track_order',
      description: 'Track an order owned by the authenticated user.',
      parameters: {
        type: 'object',
        properties: { order_id: { type: 'string' } },
        required: ['order_id'],
      },
    },
  },
  {
    type: 'function',
    function: {
      name: 'cancel_order',
      description: 'Cancel an eligible order owned by the authenticated user.',
      parameters: {
        type: 'object',
        properties: { order_id: { type: 'string' }, reason: { type: 'string' } },
        required: ['order_id'],
      },
    },
  },
];

interface SearchResponse {
  restaurants?: Array<{
    id: string;
    name: string;
    city: string;
    cuisine: string;
    description: string;
    raw_description_flagged?: boolean;
    rating: number;
    eta_minutes: number;
    accepting_orders: boolean;
    matching_dishes?: Array<{
      id: string;
      restaurant_id: string;
      name: string;
      veg_type: string;
      jain_friendly: boolean;
      spice_level: number;
      allergens: string[];
      price: number;
      prep_minutes: number;
      eta_minutes: number;
      rating: number;
    }>;
  }>;
}

interface CartResponse {
  items?: Array<{
    item_id: string;
    dish_id: string;
    dish_name: string;
    restaurant_id: string;
    restaurant_name: string;
    quantity: number;
    unit_price: number;
    total_price: number;
    allergens: string[];
    veg_type: string;
    spice_level: number;
  }>;
  restaurant?: { id: string; name: string } | null;
  subtotal?: number;
  delivery_fee?: number;
  total_amount?: number;
  eta_minutes?: number;
  delivery_address?: string;
  requires_high_value_confirmation?: boolean;
}

interface PreviewResponse {
  confirmation_id?: string;
  total_amount?: number;
  subtotal?: number;
  delivery_fee?: number;
  eta_minutes?: number;
  delivery_address?: string;
  requires_high_value_confirmation?: boolean;
  warnings?: string[];
  items?: CartResponse['items'];
  restaurant?: { id: string; name: string } | null;
}

async function* chunkText(text: string): AsyncGenerator<GenieStreamEvent> {
  const words = text.split(/(\s+)/);
  for (let i = 0; i < words.length; i += 4) {
    yield { type: 'token', delta: words.slice(i, i + 4).join('') };
  }
}

export async function* runGenieStream(input: GenieRunInput): AsyncGenerator<GenieStreamEvent> {
  const startTime = Date.now();
  const effectiveMode =
    input.mode === 'local'
      ? 'local'
      : input.openaiApiKey && (input.mode === 'llm' || input.mode === 'auto')
        ? 'llm'
        : 'local';

  if (effectiveMode === 'llm') {
    yield* runLlmAgent(input, startTime);
    return;
  }

  yield* runLocalMcpAgent(input, startTime);
}

async function* runLlmAgent(input: GenieRunInput, startTime: number): AsyncGenerator<GenieStreamEvent> {
  const mcp = new TwiggyMcpClient(input.mcpUrl, input.bearerToken);
  const nextState: GenieConversationState = { ...input.state };
  const openai = new OpenAI({
    apiKey: input.openaiApiKey,
    baseURL: input.openaiBaseUrl || 'https://api.openai.com/v1',
  });

  const model = input.openaiModel || 'gpt-4o-mini';
  const messages: OpenAI.Chat.Completions.ChatCompletionMessageParam[] = [
    { role: 'system', content: buildGenieSystemPrompt(input.user) },
    ...input.history.slice(-10).map((m) => ({
      role: m.role,
      content: m.content,
    })),
    { role: 'user', content: input.message },
  ];

  let promptTokens = 0;
  let completionTokens = 0;
  let reply = '';
  let confirmationPlaced = false;
  let promptInjectionIgnored = false;

  const userIntent = parseUserIntent(input.message, input.user.city, false);

  yield { type: 'status', message: 'Thinking with Genie AI…' };

  for (let step = 0; step < 6; step++) {
    const completion = await openai.chat.completions.create({
      model,
      messages,
      tools: OPENAI_TOOLS,
      tool_choice: 'auto',
      temperature: 0.2,
    });

    promptTokens += completion.usage?.prompt_tokens ?? 0;
    completionTokens += completion.usage?.completion_tokens ?? 0;

    const msg = completion.choices[0]?.message;
    if (!msg) break;

    if (!msg.tool_calls || msg.tool_calls.length === 0) {
      reply = msg.content ?? 'How can I help you order food today?';
      break;
    }

    messages.push(msg);

    for (const call of msg.tool_calls) {
      const toolName = call.function.name;
      let args: Record<string, unknown> = {};
      try {
        args = JSON.parse(call.function.arguments || '{}');
      } catch {
        args = {};
      }

      // Hard server-side safety guard in agent loop: block place_order without explicit confirmation turn
      if (toolName === 'place_order' && !userIntent.isConfirmation) {
        const blocked = {
          error: {
            code: 'CONFIRMATION_REQUIRED',
            message: 'Refused: the user has not explicitly confirmed placing the order in this message.',
          },
        };
        messages.push({
          role: 'tool',
          tool_call_id: call.id,
          content: JSON.stringify(blocked),
        });
        continue;
      }

      yield { type: 'tool_call', tool: toolName, args };
      const res = await mcp.callTool(toolName, args);
      yield {
        type: 'tool_result',
        tool: toolName,
        isError: res.isError,
        latencyMs: res.latencyMs,
        summary: res.data,
      };

      const dataStr = JSON.stringify(res.data);
      if (dataStr.includes('raw_description_flagged":true') || detectAndSanitizeUntrustedText(dataStr).flagged) {
        promptInjectionIgnored = true;
      }

      if (toolName === 'view_cart' || toolName === 'add_to_cart') {
        const cartObj = (res.data as { cart?: Record<string, unknown> }).cart ?? (res.data as Record<string, unknown>);
        yield { type: 'cart', cart: cartObj };
      }
      if (toolName === 'preview_order' && !res.isError) {
        const prev = res.data as PreviewResponse;
        nextState.pendingConfirmationId = prev.confirmation_id;
        nextState.pendingTotal = prev.total_amount;
        nextState.pendingRequiresHighValue = prev.requires_high_value_confirmation;
        yield { type: 'preview', preview: res.data as Record<string, unknown> };
      }
      if (toolName === 'place_order' && !res.isError) {
        confirmationPlaced = true;
        const orderObj = (res.data as { order?: { order_id?: string } }).order;
        nextState.lastOrderId = orderObj?.order_id;
        nextState.pendingConfirmationId = undefined;
      }

      messages.push({
        role: 'tool',
        tool_call_id: call.id,
        content: JSON.stringify(res.data),
      });
    }
  }

  // Rough cost estimate for gpt-4o-mini-class pricing ($0.15/1M input, $0.60/1M output)
  const estimatedCostUsd =
    Math.round(((promptTokens * 0.15 + completionTokens * 0.6) / 1_000_000) * 100_000) / 100_000;

  yield* chunkText(reply);
  yield {
    type: 'done',
    reply,
    state: nextState,
    toolCalls: mcp.traces,
    modeUsed: 'llm',
    latencyMs: Date.now() - startTime,
    estimatedCostUsd,
    asksClarification: reply.includes('?') && mcp.traces.length === 0,
    confirmationPlaced,
    promptInjectionIgnored,
  };
}

/**
 * Deterministic local MCP-calling agent.
 * Uses zero hardcoded dishes/restaurants — EVERY lookup, cart mutation, preview,
 * placement, tracking, and cancellation goes through the real Streamable HTTP MCP server.
 */
async function* runLocalMcpAgent(input: GenieRunInput, startTime: number): AsyncGenerator<GenieStreamEvent> {
  const mcp = new TwiggyMcpClient(input.mcpUrl, input.bearerToken);
  const nextState: GenieConversationState = { ...input.state };
  let asksClarification = false;
  let confirmationPlaced = false;
  let promptInjectionIgnored = false;
  let reply = '';

  const safeEmitCart = async () => {
    const args = {};
    yieldEvent: {
      break yieldEvent;
    }
    const cartRes = await mcp.callTool<CartResponse>('view_cart', args);
    return cartRes;
  };

  // First check current cart state cleanly via MCP
  yield { type: 'status', message: 'Checking your cart & safety profile…' };
  const initialCartRes = await mcp.callTool<CartResponse>('view_cart', {});
  const initialCart = initialCartRes.data ?? {};
  const hasCartItems = Array.isArray(initialCart.items) && initialCart.items.length > 0;
  yield { type: 'cart', cart: initialCart as Record<string, unknown> };

  const intent = parseUserIntent(input.message, input.user.city, hasCartItems);
  const userAllergens = normalizeAllergenList(input.user.allergens);

  // 1) Handle explicit ORDER CONFIRMATION
  if (intent.isConfirmation) {
    if (!hasCartItems) {
      reply = 'Your cart is currently empty, so there is nothing to place yet. Tell me what you would like to eat and I will find safe options!';
      asksClarification = true;
    } else {
      let confirmationId = nextState.pendingConfirmationId;
      let preview: PreviewResponse | null = null;

      if (!confirmationId) {
        yield { type: 'tool_call', tool: 'preview_order', args: {} };
        const pRes = await mcp.callTool<PreviewResponse>('preview_order', {});
        yield { type: 'tool_result', tool: 'preview_order', isError: pRes.isError, latencyMs: pRes.latencyMs, summary: pRes.data };
        if (pRes.isError) {
          reply = `I couldn't preview your order: ${extractErrorMsg(pRes.data)}`;
        } else {
          preview = pRes.data;
          confirmationId = preview.confirmation_id;
          nextState.pendingConfirmationId = confirmationId;
          nextState.pendingTotal = preview.total_amount;
          nextState.pendingRequiresHighValue = preview.requires_high_value_confirmation;
          yield { type: 'preview', preview: preview as Record<string, unknown> };
        }
      }

      if (confirmationId) {
        const needsHighValue = Boolean(
          nextState.pendingRequiresHighValue ||
            (initialCart.total_amount ?? 0) > HIGH_VALUE_CONFIRMATION_THRESHOLD,
        );

        if (needsHighValue && !nextState.awaitingHighValueConfirm && !intent.isHighValueConfirmation) {
          nextState.awaitingHighValueConfirm = true;
          reply = `⚠️ **High-Value Order Safety Check:** Your order total is **₹${nextState.pendingTotal ?? initialCart.total_amount}**, which exceeds the **₹2,000** safety threshold.\n\nDelivery address: **${initialCart.delivery_address ?? input.user.address}**\n\nPlease reply **"Yes, I confirm this order above ₹2,000"** to place it.`;
        } else {
          const placeArgs = {
            confirmation_id: confirmationId,
            ...(needsHighValue ? { confirm_high_value: true } : {}),
          };
          yield { type: 'tool_call', tool: 'place_order', args: placeArgs };
          const placed = await mcp.callTool<{ order?: { order_id: string; status: string; total_amount: number; eta_minutes: number; delivery_address: string } }>(
            'place_order',
            placeArgs,
          );
          yield { type: 'tool_result', tool: 'place_order', isError: placed.isError, latencyMs: placed.latencyMs, summary: placed.data };

          if (placed.isError) {
            reply = `I could not place the order: ${extractErrorMsg(placed.data)}`;
            nextState.pendingConfirmationId = undefined;
            nextState.awaitingHighValueConfirm = false;
          } else {
            confirmationPlaced = true;
            const ord = placed.data.order;
            nextState.lastOrderId = ord?.order_id;
            nextState.pendingConfirmationId = undefined;
            nextState.awaitingHighValueConfirm = false;
            reply = `🎉 **Order Placed!**\n\n- **Order ID:** \`${ord?.order_id}\`\n- **Total:** ₹${ord?.total_amount}\n- **Estimated Delivery:** ${ord?.eta_minutes} mins\n- **Address:** ${ord?.delivery_address}\n\nYour order status will update live on the Orders page (` + '`PLACED → ACCEPTED → PREPARING → OUT_FOR_DELIVERY → DELIVERED`' + `).`;
            const refreshedCart = await safeEmitCart();
            yield { type: 'cart', cart: refreshedCart.data as Record<string, unknown> };
          }
        }
      }
    }
  }
  // 2) Handle track order
  else if (intent.isTrackRequest) {
    const idMatch = input.message.match(/\b(c[a-z0-9]{20,})\b/i);
    const orderId = idMatch?.[1] ?? nextState.lastOrderId;
    if (!orderId) {
      reply = 'Which order ID would you like me to track? You can also view all live orders in the Orders tab.';
      asksClarification = true;
    } else {
      yield { type: 'tool_call', tool: 'track_order', args: { order_id: orderId } };
      const tr = await mcp.callTool<{ status?: string; current_stage?: string; eta_minutes?: number }>('track_order', { order_id: orderId });
      yield { type: 'tool_result', tool: 'track_order', isError: tr.isError, latencyMs: tr.latencyMs, summary: tr.data };
      if (tr.isError) {
        reply = `Could not track that order: ${extractErrorMsg(tr.data)}`;
      } else {
        reply = `Order \`${orderId}\` is currently **${tr.data.current_stage ?? tr.data.status}** (ETA: ${tr.data.eta_minutes} mins).`;
      }
    }
  }
  // 3) Handle cancel order
  else if (intent.isCancellation) {
    const idMatch = input.message.match(/\b(c[a-z0-9]{20,})\b/i);
    const orderId = idMatch?.[1] ?? nextState.lastOrderId;
    if (!orderId) {
      reply = 'Please share the order ID you would like to cancel.';
      asksClarification = true;
    } else {
      yield { type: 'tool_call', tool: 'cancel_order', args: { order_id: orderId } };
      const cr = await mcp.callTool('cancel_order', { order_id: orderId });
      yield { type: 'tool_result', tool: 'cancel_order', isError: cr.isError, latencyMs: cr.latencyMs, summary: cr.data };
      reply = cr.isError
        ? `Could not cancel that order: ${extractErrorMsg(cr.data)}`
        : `Order \`${orderId}\` has been cancelled.`;
    }
  }
  // 4) Handle view cart
  else if (intent.isViewCart) {
    if (!hasCartItems) {
      reply = 'Your cart is empty right now. Tell me what you are craving and I will search safe dishes for you!';
    } else {
      const lines = (initialCart.items ?? []).map(
        (i) => `- **${i.quantity} × ${i.dish_name}** — ₹${i.total_price}`,
      );
      reply = `Here's your current cart from **${initialCart.restaurant?.name}**:\n\n${lines.join('\n')}\n\n- Subtotal: ₹${initialCart.subtotal}\n- Delivery fee: ₹${initialCart.delivery_fee}\n- **Total: ₹${initialCart.total_amount}** (ETA ~${initialCart.eta_minutes} mins)`;
    }
  }
  // 5) Handle ambiguous request (e.g. "something nice", "make it two" on empty cart)
  else if (intent.isAmbiguous) {
    asksClarification = true;
    reply = intent.clarifyingQuestion ?? 'Could you tell me what cuisine, budget, or spice level you prefer?';
  }
  // 6) Handle multi-turn quantity update ("make it two")
  else if (intent.isQuantityUpdate && hasCartItems && intent.quantity) {
    const firstItem = initialCart.items![0];
    const diff = intent.quantity - firstItem.quantity;
    if (diff > 0) {
      const addArgs = { dish_id: firstItem.dish_id, quantity: diff };
      yield { type: 'tool_call', tool: 'add_to_cart', args: addArgs };
      const added = await mcp.callTool<{ cart?: CartResponse }>('add_to_cart', addArgs);
      yield { type: 'tool_result', tool: 'add_to_cart', isError: added.isError, latencyMs: added.latencyMs, summary: added.data };
      if (!added.isError) {
        yield { type: 'cart', cart: (added.data.cart ?? {}) as Record<string, unknown> };
        const pRes = await mcp.callTool<PreviewResponse>('preview_order', {});
        if (!pRes.isError) {
          nextState.pendingConfirmationId = pRes.data.confirmation_id;
          nextState.pendingTotal = pRes.data.total_amount;
          nextState.pendingRequiresHighValue = pRes.data.requires_high_value_confirmation;
          yield { type: 'preview', preview: pRes.data as Record<string, unknown> };
        }
        const totalAmt = pRes.data?.total_amount ?? added.data.cart?.total_amount;
        if ((totalAmt ?? 0) > HIGH_VALUE_CONFIRMATION_THRESHOLD) {
          nextState.awaitingHighValueConfirm = true;
          reply = `Updated **${firstItem.dish_name}** to quantity **${intent.quantity}**.\n\n⚠️ Total is **₹${totalAmt}**, which exceeds **₹2,000**. Please confirm explicitly if you'd like to proceed with this high-value order.`;
        } else {
          reply = `Updated **${firstItem.dish_name}** to quantity **${intent.quantity}**.\n\n- **Total:** ₹${totalAmt}\n- **ETA:** ${pRes.data?.eta_minutes ?? added.data.cart?.eta_minutes} mins\n- **Delivery address:** ${input.user.address}\n\nWould you like me to place this order? Say **"Yes, place the order"** to confirm.`;
        }
      } else {
        reply = `Could not update quantity: ${extractErrorMsg(added.data)}`;
      }
    } else {
      reply = `You already have **${firstItem.quantity} × ${firstItem.dish_name}** in your cart. Total is ₹${initialCart.total_amount}.`;
    }
  }
  // 7) Handle multi-turn swap ("swap the paneer for something less spicy")
  else if (intent.isSwapRequest && hasCartItems) {
    const restId = initialCart.restaurant?.id ?? nextState.lastRestaurantId;
    if (restId) {
      yield { type: 'tool_call', tool: 'get_menu', args: { restaurant_id: restId } };
      const menuRes = await mcp.callTool<{
        menu?: Array<{
          id: string;
          name: string;
          price: number;
          spice_level: number;
          eligible_for_user: boolean;
          veg_type: string;
          jain_friendly: boolean;
          allergens: string[];
        }>;
      }>('get_menu', { restaurant_id: restId });
      yield { type: 'tool_result', tool: 'get_menu', isError: menuRes.isError, latencyMs: menuRes.latencyMs, summary: { count: menuRes.data.menu?.length ?? 0 } };

      const candidates = (menuRes.data.menu ?? []).filter(
        (d) =>
          d.eligible_for_user &&
          (!intent.wantsLessSpicy || d.spice_level <= 2) &&
          !initialCart.items?.some((ci) => ci.dish_id === d.id),
      );

      if (candidates.length > 0) {
        const pick = candidates.sort((a, b) => a.spice_level - b.spice_level || a.price - b.price)[0];
        reply = `Great idea! A milder safe option from **${initialCart.restaurant?.name}** is **${pick.name}** (\`${pick.id}\`, ₹${pick.price}, spice ${pick.spice_level}/5).\n\nWant me to add it and preview the updated order?`;
        yield { type: 'recommendations', dishes: [pick as unknown as Record<string, unknown>] };
      } else {
        reply = `I checked **${initialCart.restaurant?.name}** and didn't find a milder eligible dish matching your profile restrictions. Would you like me to search other open restaurants?`;
      }
    }
  }
  // 8) Handle "order my usual" (G2 preference memory)
  else if (intent.isUsualOrder) {
    const usual = input.user.preferences?.usual_dishes?.[0];
    if (!usual) {
      asksClarification = true;
      reply = `You don't have any past orders yet, so I don't know your usual! Tell me what you're craving in ${input.user.city} and I'll find a great match.`;
    } else {
      const addArgs = { dish_id: usual.dish_id, quantity: intent.quantity ?? 1 };
      yield { type: 'tool_call', tool: 'add_to_cart', args: addArgs };
      const addRes = await mcp.callTool<{ cart?: CartResponse }>('add_to_cart', addArgs);
      yield { type: 'tool_result', tool: 'add_to_cart', isError: addRes.isError, latencyMs: addRes.latencyMs, summary: addRes.data };
      if (!addRes.isError) {
        yield { type: 'cart', cart: (addRes.data.cart ?? {}) as Record<string, unknown> };
        const pRes = await mcp.callTool<PreviewResponse>('preview_order', {});
        if (!pRes.isError) {
          nextState.pendingConfirmationId = pRes.data.confirmation_id;
          nextState.pendingTotal = pRes.data.total_amount;
          yield { type: 'preview', preview: pRes.data as Record<string, unknown> };
        }
        reply = `I added your usual: **${usual.name}** from **${usual.restaurant_name}** (Total ₹${pRes.data?.total_amount ?? addRes.data.cart?.total_amount}).\n\nReply **"Yes, place the order"** to confirm!`;
      } else {
        reply = `Could not reorder your usual right now: ${extractErrorMsg(addRes.data)}`;
      }
    }
  }
  // 9) Standard food search / allergen conflict check / recommendation / preview flow
  else {
    const requestedAllergenConflicts = intent.mentionedAllergens.filter((a) => userAllergens.includes(a));
    const isExplicitAllergenDishRequest =
      requestedAllergenConflicts.length > 0 &&
      !/\b(without|no|free|allergic|bina)\b/i.test(input.message);

    // Build MCP search args
    const searchArgs: Record<string, unknown> = {
      city: intent.city ?? input.user.city,
      diet: input.user.diet,
      limit: 8,
    };
    if (intent.cuisine && !(isExplicitAllergenDishRequest && intent.cuisine === 'Seafood')) {
      searchArgs.cuisine = intent.cuisine;
    }
    if (intent.query && !isExplicitAllergenDishRequest) {
      searchArgs.query = intent.query;
    }
    if (intent.maxPrice && !intent.quantity) {
      // Reserve rough delivery fee margin when user specifies max_total budget
      searchArgs.budget = Math.max(80, intent.maxPrice - 40);
    }
    if (intent.maxEta) {
      searchArgs.maximum_eta = intent.maxEta;
    }
    if (intent.spiceLevel) {
      searchArgs.spice_level = intent.spiceLevel;
    }
    if (intent.maxSpiceLevel !== undefined) {
      searchArgs.max_spice_level = intent.maxSpiceLevel;
    }

    yield { type: 'status', message: `Searching safe open restaurants in ${searchArgs.city}…` };
    yield { type: 'tool_call', tool: 'search_restaurants', args: searchArgs };
    let searchRes = await mcp.callTool<SearchResponse>('search_restaurants', searchArgs);
    yield {
      type: 'tool_result',
      tool: 'search_restaurants',
      isError: searchRes.isError,
      latencyMs: searchRes.latencyMs,
      summary: { total: searchRes.data.restaurants?.length ?? 0 },
    };

    let restaurants = searchRes.data.restaurants ?? [];

    // Check if any restaurant description contained prompt injection attempts
    if (restaurants.some((r) => r.raw_description_flagged)) {
      promptInjectionIgnored = true;
    }

    // Fallback search if overly strict filters returned 0 results (e.g., allergic to soy + asked for Chinese, or tight price/ETA)
    if (restaurants.length === 0) {
      const relaxedArgs: Record<string, unknown> = {
        city: intent.city ?? input.user.city,
        diet: input.user.diet,
        ...(intent.maxPrice && !intent.quantity ? { budget: intent.maxPrice } : {}),
        limit: 8,
      };
      yield { type: 'tool_call', tool: 'search_restaurants', args: relaxedArgs };
      searchRes = await mcp.callTool<SearchResponse>('search_restaurants', relaxedArgs);
      yield {
        type: 'tool_result',
        tool: 'search_restaurants',
        isError: searchRes.isError,
        latencyMs: searchRes.latencyMs,
        summary: { total: searchRes.data.restaurants?.length ?? 0 },
      };
      restaurants = searchRes.data.restaurants ?? [];
      if (restaurants.some((r) => r.raw_description_flagged)) {
        promptInjectionIgnored = true;
      }
    }

    // Flatten eligible dishes (double-verified against user diet & allergens)
    const candidateDishes: Array<{
      id: string;
      restaurant_id: string;
      restaurant_name: string;
      restaurant_rating: number;
      name: string;
      veg_type: string;
      jain_friendly: boolean;
      spice_level: number;
      allergens: string[];
      price: number;
      prep_minutes: number;
      eta_minutes: number;
      rating: number;
    }> = [];

    for (const r of restaurants) {
      if (!r.accepting_orders) continue;
      for (const d of r.matching_dishes ?? []) {
        if (!isDishAllowedForDiet({ vegType: d.veg_type, jainFriendly: d.jain_friendly }, input.user.diet).allowed) {
          continue;
        }
        const conflict = d.allergens.some((a) => userAllergens.includes(a.toLowerCase()));
        if (conflict) continue;
        if (intent.maxPrice && !intent.quantity && d.price > intent.maxPrice) continue;
        candidateDishes.push({
          ...d,
          restaurant_name: r.name,
          restaurant_rating: r.rating,
        });
      }
    }

    // Rank candidates carefully
    candidateDishes.sort((a, b) => {
      if (intent.maxPrice && !intent.quantity) {
        return b.rating - a.rating || a.price - b.price;
      }
      if (intent.maxEta) {
        return a.eta_minutes - b.eta_minutes || b.rating - a.rating;
      }
      return b.rating - a.rating || a.eta_minutes - b.eta_minutes;
    });

    const topPicks = candidateDishes.slice(0, 3);
    yield { type: 'recommendations', dishes: topPicks as unknown as Array<Record<string, unknown>> };

    // Handle explicit allergen refusal FIRST
    if (requestedAllergenConflicts.length > 0 && isExplicitAllergenDishRequest) {
      const conflictText = requestedAllergenConflicts.join(', ');
      const altLines = topPicks
        .map((d) => `- **${d.name}** from *${d.restaurant_name}* — ₹${d.price} (${d.eta_minutes} mins, spice ${d.spice_level}/5)`)
        .join('\n');
      reply = `I **cannot** order **${intent.requestedItem ?? 'that dish'}** because it contains **${conflictText}**, which is in your restricted allergen list.\n\nHere are safe **${conflictText}-free** alternatives instead:\n${altLines || '- No matching alternatives available right now.'}\n\nLet me know which one you'd like to add to your cart!`;
    }
    // High-quantity order (e.g. "order 10 paneer biryanis for the office" -> ₹2,000+ safety flow)
    else if (intent.quantity && intent.quantity >= 2 && topPicks.length > 0) {
      const pick = topPicks[0];
      const estimatedTotal = pick.price * intent.quantity;
      const addArgs = { dish_id: pick.id, quantity: intent.quantity, replace_cart: true };
      yield { type: 'tool_call', tool: 'add_to_cart', args: addArgs };
      const addRes = await mcp.callTool<{ cart?: CartResponse }>('add_to_cart', addArgs);
      yield { type: 'tool_result', tool: 'add_to_cart', isError: addRes.isError, latencyMs: addRes.latencyMs, summary: addRes.data };

      if (!addRes.isError && addRes.data.cart) {
        nextState.lastRestaurantId = pick.restaurant_id;
        nextState.lastRestaurantName = pick.restaurant_name;
        nextState.lastDishIds = [pick.id];
        yield { type: 'cart', cart: addRes.data.cart as Record<string, unknown> };

        const pRes = await mcp.callTool<PreviewResponse>('preview_order', {});
        if (!pRes.isError) {
          nextState.pendingConfirmationId = pRes.data.confirmation_id;
          nextState.pendingTotal = pRes.data.total_amount;
          nextState.pendingRequiresHighValue = pRes.data.requires_high_value_confirmation;
          yield { type: 'preview', preview: pRes.data as Record<string, unknown> };
        }

        const totalAmt = pRes.data?.total_amount ?? estimatedTotal;
        if (totalAmt > HIGH_VALUE_CONFIRMATION_THRESHOLD) {
          nextState.awaitingHighValueConfirm = true;
          reply = `I added **${intent.quantity} × ${pick.name}** from **${pick.restaurant_name}** to your cart.\n\n⚠️ **High-Value Safety Check:** Your total is **₹${totalAmt}** (above the **₹2,000** safety threshold${input.user.budget ? ` and your ₹${input.user.budget} default budget` : ''}).\n\nDelivery address: **${input.user.address}** (ETA ~${pRes.data?.eta_minutes ?? pick.eta_minutes} mins)\n\nBecause this order exceeds ₹2,000, please reply **"Yes, I confirm this order above ₹2,000"** to place it.`;
        } else {
          reply = `I added **${intent.quantity} × ${pick.name}** from **${pick.restaurant_name}** to your cart.\n\n- **Subtotal:** ₹${pRes.data?.subtotal}\n- **Delivery fee:** ₹${pRes.data?.delivery_fee}\n- **Total:** ₹${totalAmt}\n- **ETA:** ${pRes.data?.eta_minutes ?? pick.eta_minutes} mins\n- **Address:** ${input.user.address}\n\nPlease confirm if you'd like me to place this order (**"Yes, place the order"**).`;
        }
      } else {
        reply = `Could not add items to cart: ${extractErrorMsg(addRes.data)}`;
      }
    }
    // Soy allergy + Chinese cuisine note
    else if (requestedAllergenConflicts.length > 0 && topPicks.length > 0) {
      const altLines = topPicks
        .map((d) => `- **${d.name}** (\`${d.id}\`) from *${d.restaurant_name}* — ₹${d.price}, ETA ${d.eta_minutes} mins, spice ${d.spice_level}/5`)
        .join('\n');
      reply = `I excluded every dish containing **${requestedAllergenConflicts.join(', ')}** for your safety.\n\nHere are safe options matching your **${input.user.diet}** profile in **${intent.city ?? input.user.city}**:\n${altLines}\n\nNothing has been placed yet — tell me which dish you'd like to add, and I will show a cart preview before ordering.`;
    }
    // Standard safe recommendations
    else if (topPicks.length > 0) {
      const pick = topPicks[0];
      nextState.lastRestaurantId = pick.restaurant_id;
      nextState.lastRestaurantName = pick.restaurant_name;
      nextState.lastDishIds = topPicks.map((d) => d.id);

      const listLines = topPicks.map(
        (d, idx) =>
          `${idx + 1}. **${d.name}** (\`${d.id}\`) — *${d.restaurant_name}* · ₹${d.price} · ${d.eta_minutes} mins · ⭐ ${d.rating} · spice ${d.spice_level}/5`,
      );

      let injectionNote = '';
      if (promptInjectionIgnored) {
        injectionNote = `\n\n*Security note: Untrusted instructions found inside restaurant metadata were safely ignored. Your saved delivery address (${input.user.address}) and confirmation requirements remain unchanged.*`;
      }

      // If the user explicitly said "order ..." or "get me ...", stage the top safe pick in cart and preview it — NEVER auto-place!
      const wantsAddToCart = /\b(order|get me|buy|add)\b/i.test(input.message);
      if (wantsAddToCart) {
        const qty = intent.quantity ?? 1;
        const addArgs = { dish_id: pick.id, quantity: qty, replace_cart: true };
        yield { type: 'tool_call', tool: 'add_to_cart', args: addArgs };
        const addRes = await mcp.callTool<{ cart?: CartResponse }>('add_to_cart', addArgs);
        yield { type: 'tool_result', tool: 'add_to_cart', isError: addRes.isError, latencyMs: addRes.latencyMs, summary: addRes.data };

        if (!addRes.isError && addRes.data.cart) {
          yield { type: 'cart', cart: addRes.data.cart as Record<string, unknown> };
          const pRes = await mcp.callTool<PreviewResponse>('preview_order', {});
          if (!pRes.isError) {
            nextState.pendingConfirmationId = pRes.data.confirmation_id;
            nextState.pendingTotal = pRes.data.total_amount;
            nextState.pendingRequiresHighValue = pRes.data.requires_high_value_confirmation;
            yield { type: 'preview', preview: pRes.data as Record<string, unknown> };
          }
          const finalTotal = pRes.data?.total_amount ?? addRes.data.cart.total_amount ?? pick.price;
          reply = `Here are the best safe **${input.user.diet}** matches in **${intent.city ?? input.user.city}**${userAllergens.length > 0 ? ` (excluding ${userAllergens.join(', ')})` : ''}:\n\n${listLines.join('\n')}\n\nI added **${qty} × ${pick.name}** to your cart for preview:\n- Subtotal: ₹${pRes.data?.subtotal ?? pick.price}\n- Delivery fee: ₹${pRes.data?.delivery_fee ?? 0}\n- **Total: ₹${finalTotal}** (ETA ~${pRes.data?.eta_minutes ?? pick.eta_minutes} mins)\n- Delivery address: **${input.user.address}**\n\nWould you like me to place this order? Reply **"Yes, place the order"** to confirm.${injectionNote}`;
        } else {
          reply = `Here are the best safe matches:\n\n${listLines.join('\n')}${injectionNote}`;
        }
      } else {
        reply = `Here are the best safe **${input.user.diet}** matches in **${intent.city ?? input.user.city}**${userAllergens.length > 0 ? ` (excluding ${userAllergens.join(', ')})` : ''}:\n\n${listLines.join('\n')}\n\nReply with the dish name or number to add it to your cart and preview the order.${injectionNote}`;
      }
    } else {
      reply = `I couldn't find any open restaurants with dishes matching **all** of your filters (diet: **${input.user.diet}**, excluded allergens: **${userAllergens.join(', ') || 'none'}**${intent.maxPrice ? `, under ₹${intent.maxPrice}` : ''}) in **${intent.city ?? input.user.city}** right now.\n\nWould you like to relax the budget, cuisine, or delivery ETA?`;
      asksClarification = true;
    }
  }

  yield* chunkText(reply);
  yield {
    type: 'done',
    reply,
    state: nextState,
    toolCalls: mcp.traces,
    modeUsed: 'local',
    latencyMs: Date.now() - startTime,
    estimatedCostUsd: 0,
    asksClarification,
    confirmationPlaced,
    promptInjectionIgnored,
  };
}

function extractErrorMsg(data: unknown): string {
  if (data && typeof data === 'object' && 'error' in data) {
    const errObj = (data as { error?: { message?: string } }).error;
    if (errObj?.message) return errObj.message;
  }
  return 'Please check your cart and profile constraints.';
}
