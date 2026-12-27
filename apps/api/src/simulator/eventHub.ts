import { EventEmitter } from 'node:events';

export const orderEventEmitter = new EventEmitter();
orderEventEmitter.setMaxListeners(200);

export function emitOrderUpdate(order: { order_id: string; user_id: string; [key: string]: unknown }): void {
  orderEventEmitter.emit(`order:${order.order_id}`, order);
  orderEventEmitter.emit(`user:${order.user_id}`, order);
}
