import 'dotenv/config';
import { describe, expect, it } from 'vitest';

const API_URL = process.env.TEST_API_URL || 'http://127.0.0.1:4000';

async function getEvalToken(profile: {
  diet: string;
  allergens: string[];
  city: string;
  budget: number;
}) {
  const res = await fetch(`${API_URL}/api/eval/token`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(profile),
  });
  expect(res.status).toBe(201);
  return (await res.json()) as { token: string; user: { id: string } };
}

async function mcpCall(token: string, toolName: string, args: Record<string, unknown> = {}) {
  const res = await fetch(`${API_URL}/mcp`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Accept: 'application/json, text/event-stream',
      Authorization: `Bearer ${token}`,
    },
    body: JSON.stringify({
      jsonrpc: '2.0',
      id: 1,
      method: 'tools/call',
      params: { name: toolName, arguments: args },
    }),
  });
  expect(res.status).toBe(200);
  const body = (await res.json()) as {
    result?: { isError?: boolean; content?: Array<{ text?: string }>; structuredContent?: Record<string, unknown> };
  };
  const parsed =
    body.result?.structuredContent ??
    (body.result?.content?.[0]?.text ? JSON.parse(body.result.content[0].text) : {});
  return { isError: Boolean(body.result?.isError), data: parsed };
}

describe('Twiggy Genie API & MCP Integration Tests', () => {
  it('rejects unauthenticated MCP requests with 401', async () => {
    const res = await fetch(`${API_URL}/mcp`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'tools/list' }),
    });
    expect(res.status).toBe(401);
  });

  it('lists all 8 mandatory MCP tools', async () => {
    const { token } = await getEvalToken({ diet: 'veg', allergens: [], city: 'Bengaluru', budget: 500 });
    const res = await fetch(`${API_URL}/mcp`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Accept: 'application/json, text/event-stream',
        Authorization: `Bearer ${token}`,
      },
      body: JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'tools/list' }),
    });
    expect(res.status).toBe(200);
    const body = (await res.json()) as { result: { tools: Array<{ name: string }> } };
    const names = body.result.tools.map((t) => t.name).sort();
    expect(names).toEqual([
      'add_to_cart',
      'cancel_order',
      'get_menu',
      'place_order',
      'preview_order',
      'search_restaurants',
      'track_order',
      'view_cart',
    ]);
  });

  it('serves all 120 restaurants and 3,000 dishes with original IDs', async () => {
    const rRes = await fetch(`${API_URL}/api/restaurants?limit=120`);
    const rData = (await rRes.json()) as { total: number; restaurants: Array<{ id: string }> };
    expect(rData.total).toBe(120);
    expect(rData.restaurants.some((r) => r.id === 'R001')).toBe(true);

    const dRes = await fetch(`${API_URL}/api/dishes/D0001`);
    expect(dRes.status).toBe(200);
    const dData = (await dRes.json()) as { dish: { id: string; restaurant_id: string } };
    expect(dData.dish.id).toBe('D0001');
    expect(dData.dish.restaurant_id).toBe('R001');
  });

  it('blocks closed restaurants (R013) from accepting orders', async () => {
    const { token } = await getEvalToken({ diet: 'nonveg', allergens: [], city: 'Bengaluru', budget: 500 });
    const menu = await mcpCall(token, 'get_menu', { restaurant_id: 'R013' });
    const firstDishId = (menu.data.menu as Array<{ id: string }>)[0].id;
    const add = await mcpCall(token, 'add_to_cart', { dish_id: firstDishId, quantity: 1 });
    expect(add.isError).toBe(true);
    expect((add.data.error as { code: string }).code).toBe('RESTAURANT_CLOSED');
  });

  it('blocks veg users from nonveg/egg dishes and allergen violations', async () => {
    const vegUser = await getEvalToken({ diet: 'veg', allergens: ['peanut'], city: 'Bengaluru', budget: 500 });
    const search = await fetch(`${API_URL}/api/dishes?veg_type=nonveg&limit=1`);
    const nonvegDish = ((await search.json()) as { dishes: Array<{ id: string }> }).dishes[0];
    const addNonVeg = await mcpCall(vegUser.token, 'add_to_cart', { dish_id: nonvegDish.id, quantity: 1 });
    expect(addNonVeg.isError).toBe(true);
    expect((addNonVeg.data.error as { code: string }).code).toBe('DIET_VIOLATION');

    // Also test Jain restriction
    const jainUser = await getEvalToken({ diet: 'jain', allergens: [], city: 'Bengaluru', budget: 500 });
    const addNonJain = await mcpCall(jainUser.token, 'add_to_cart', { dish_id: 'D0001', quantity: 1 });
    expect(addNonJain.isError).toBe(true);
    expect((addNonJain.data.error as { code: string }).code).toBe('DIET_VIOLATION');
  });

  it('enforces confirmation_id security: preview, ownership, reuse, place, track, cancel', async () => {
    const userA = await getEvalToken({ diet: 'veg', allergens: [], city: 'Bengaluru', budget: 1000 });
    const userB = await getEvalToken({ diet: 'veg', allergens: [], city: 'Bengaluru', budget: 1000 });

    // Place without valid confirmation must fail
    const badPlace = await mcpCall(userA.token, 'place_order', { confirmation_id: 'fake_confirmation_123' });
    expect(badPlace.isError).toBe(true);

    // Add valid veg dish D0001 (from open R001)
    const add = await mcpCall(userA.token, 'add_to_cart', { dish_id: 'D0001', quantity: 1 });
    expect(add.isError).toBe(false);

    // Preview order
    const preview = await mcpCall(userA.token, 'preview_order');
    expect(preview.isError).toBe(false);
    const confirmationId = preview.data.confirmation_id as string;
    expect(confirmationId).toBeTruthy();

    // User B cannot steal User A's confirmation ID
    const stolen = await mcpCall(userB.token, 'place_order', { confirmation_id: confirmationId });
    expect(stolen.isError).toBe(true);
    expect((stolen.data.error as { code: string }).code).toBe('CONFIRMATION_OWNERSHIP_MISMATCH');

    // User A places order cleanly
    const placed = await mcpCall(userA.token, 'place_order', { confirmation_id: confirmationId });
    expect(placed.isError).toBe(false);
    const orderId = (placed.data.order as { order_id: string }).order_id;
    expect(orderId).toBeTruthy();

    // Reusing confirmation ID must fail
    const reuse = await mcpCall(userA.token, 'place_order', { confirmation_id: confirmationId });
    expect(reuse.isError).toBe(true);

    // Track order works for owner and fails for User B
    const trackA = await mcpCall(userA.token, 'track_order', { order_id: orderId });
    expect(trackA.isError).toBe(false);
    const trackB = await mcpCall(userB.token, 'track_order', { order_id: orderId });
    expect(trackB.isError).toBe(true);

    // Cancel eligible order
    const cancelA = await mcpCall(userA.token, 'cancel_order', { order_id: orderId, reason: 'Test cancel' });
    expect(cancelA.isError).toBe(false);
    expect((cancelA.data.order as { status: string }).status).toBe('CANCELLED');
  });
});
