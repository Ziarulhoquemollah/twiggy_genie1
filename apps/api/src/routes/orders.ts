import { Router } from 'express';
import { CancelOrderSchema, PlaceOrderSchema } from '@twiggy/shared';
import { requireAuth } from '../middleware/auth.js';
import {
  cancelOrder,
  getOrderById,
  listOrders,
  placeOrder,
  previewOrder,
} from '../services/orderService.js';
import { orderEventEmitter } from '../simulator/eventHub.js';

export const ordersRouter = Router();

ordersRouter.use(requireAuth);

ordersRouter.post('/preview', async (req, res, next) => {
  try {
    const preview = await previewOrder(req.user!);
    res.json(preview);
  } catch (err) {
    next(err);
  }
});

ordersRouter.post('/place', async (req, res, next) => {
  try {
    const parsed = PlaceOrderSchema.parse(req.body);
    const order = await placeOrder(req.user!, {
      confirmationId: parsed.confirmation_id,
      confirmHighValue: parsed.confirm_high_value,
    });
    res.status(201).json({ order });
  } catch (err) {
    next(err);
  }
});

ordersRouter.get('/', async (req, res, next) => {
  try {
    const result = await listOrders(req.user!);
    res.json(result);
  } catch (err) {
    next(err);
  }
});

ordersRouter.get('/:id', async (req, res, next) => {
  try {
    const order = await getOrderById(req.user!, req.params.id);
    res.json({ order });
  } catch (err) {
    next(err);
  }
});

// G3: Live order tracking over Server-Sent Events (SSE)
ordersRouter.get('/:id/stream', async (req, res, next) => {
  try {
    const order = await getOrderById(req.user!, req.params.id);

    res.setHeader('Content-Type', 'text/event-stream');
    res.setHeader('Cache-Control', 'no-cache, no-transform');
    res.setHeader('Connection', 'keep-alive');
    res.flushHeaders();

    const send = (payload: unknown) => {
      res.write(`data: ${JSON.stringify(payload)}\n\n`);
    };

    send(order);

    const eventKey = `order:${order.order_id}`;
    const listener = (updated: unknown) => send(updated);
    orderEventEmitter.on(eventKey, listener);

    const keepAlive = setInterval(() => {
      res.write(': ping\n\n');
    }, 15000);

    req.on('close', () => {
      clearInterval(keepAlive);
      orderEventEmitter.off(eventKey, listener);
    });
  } catch (err) {
    next(err);
  }
});

ordersRouter.post('/:id/cancel', async (req, res, next) => {
  try {
    const parsed = CancelOrderSchema.parse(req.body ?? {});
    const order = await cancelOrder(req.user!, req.params.id, parsed.reason);
    res.json({ order });
  } catch (err) {
    next(err);
  }
});
