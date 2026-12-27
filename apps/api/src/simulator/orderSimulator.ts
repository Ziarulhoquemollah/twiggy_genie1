import type { OrderStatus } from '@prisma/client';
import { ORDER_LIFECYCLE_FLOW } from '@twiggy/shared';
import { config } from '../config.js';
import { prisma } from '../db.js';
import { formatOrder } from '../services/orderService.js';
import { emitOrderUpdate } from './eventHub.js';

const STAGE_NOTES: Record<OrderStatus, string> = {
  PLACED: 'Order placed and sent to restaurant.',
  ACCEPTED: 'Restaurant accepted your order and confirmed prep time.',
  PREPARING: 'Chef is freshly preparing your dishes.',
  OUT_FOR_DELIVERY: 'Delivery partner picked up your order and is on the way.',
  DELIVERED: 'Order delivered! Enjoy your meal.',
  CANCELLED: 'Order cancelled.',
};

let simulatorTimer: NodeJS.Timeout | null = null;
let tickInProgress = false;

function nextStatus(current: OrderStatus): OrderStatus | null {
  const idx = ORDER_LIFECYCLE_FLOW.indexOf(current as (typeof ORDER_LIFECYCLE_FLOW)[number]);
  if (idx === -1 || idx >= ORDER_LIFECYCLE_FLOW.length - 1) return null;
  return ORDER_LIFECYCLE_FLOW[idx + 1];
}

export async function runSimulatorTick(): Promise<number> {
  if (tickInProgress) return 0;
  tickInProgress = true;
  let advancedCount = 0;

  try {
    const now = new Date();
    const dueOrders = await prisma.order.findMany({
      where: {
        status: { in: ['PLACED', 'ACCEPTED', 'PREPARING', 'OUT_FOR_DELIVERY'] },
        nextAdvanceAt: { lte: now },
      },
      take: 50,
    });

    for (const order of dueOrders) {
      const next = nextStatus(order.status);
      if (!next) continue;

      const nextAdvanceAt =
        next === 'DELIVERED' ? null : new Date(Date.now() + config.orderSimIntervalMs);

      // Atomic conditional transition avoids duplicate advances across workers
      const updated = await prisma.order.updateMany({
        where: {
          id: order.id,
          status: order.status,
          nextAdvanceAt: { lte: now },
        },
        data: {
          status: next,
          nextAdvanceAt,
        },
      });

      if (updated.count === 1) {
        await prisma.orderStatusHistory.create({
          data: {
            orderId: order.id,
            status: next,
            note: STAGE_NOTES[next],
          },
        });
        const fresh = await prisma.order.findUnique({
          where: { id: order.id },
          include: {
            restaurant: true,
            items: true,
            statusHistory: { orderBy: { createdAt: 'asc' } },
          },
        });
        if (fresh) {
          emitOrderUpdate(formatOrder(fresh));
        }
        advancedCount += 1;
      }
    }
  } catch (err) {
    console.error('[order-simulator]', err);
  } finally {
    tickInProgress = false;
  }

  return advancedCount;
}

export function startOrderSimulator(): void {
  if (!config.orderSimEnabled || simulatorTimer) return;
  const pollMs = Math.max(1000, Math.min(config.orderSimIntervalMs / 2, 5000));
  simulatorTimer = setInterval(() => {
    void runSimulatorTick();
  }, pollMs);
  console.log(
    `[order-simulator] started (stage interval=${config.orderSimIntervalMs}ms, poll=${pollMs}ms)`,
  );
}

export function stopOrderSimulator(): void {
  if (simulatorTimer) {
    clearInterval(simulatorTimer);
    simulatorTimer = null;
  }
}
