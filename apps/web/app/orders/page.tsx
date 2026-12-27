'use client';

import React, { useCallback, useEffect, useState } from 'react';
import Link from 'next/link';
import { Clock, MapPin, Package, RefreshCw, XCircle } from 'lucide-react';
import { API_URL, apiFetch, getStoredToken, type OrderData } from '@/lib/api';
import { useApp } from '@/components/AppProvider';
import { OrderStepper } from '@/components/OrderStepper';

export default function OrdersPage() {
  const { user, showToast } = useApp();
  const [orders, setOrders] = useState<OrderData[]>([]);
  const [loading, setLoading] = useState(true);
  const activeOrderIds = orders
    .filter((order) => !['DELIVERED', 'CANCELLED'].includes(order.status))
    .map((order) => order.order_id)
    .join(',');

  const loadOrders = useCallback(async () => {
    if (!user) return;
    try {
      const res = await apiFetch<{ orders: OrderData[] }>('/api/orders');
      setOrders(res.orders);
    } catch {
      showToast('Failed to load orders.', 'error');
    } finally {
      setLoading(false);
    }
  }, [user, showToast]);

  useEffect(() => {
    void loadOrders();
  }, [loadOrders]);

  // G3: Live SSE subscriptions for every active order!
  useEffect(() => {
    const token = getStoredToken();
    if (!user || !token) return;

    const sources: EventSource[] = [];

    for (const orderId of activeOrderIds.split(',').filter(Boolean)) {
      const es = new EventSource(
        `${API_URL}/api/orders/${orderId}/stream?token=${encodeURIComponent(token)}`,
      );
      es.onmessage = (evt) => {
        try {
          const updated = JSON.parse(evt.data) as OrderData;
          setOrders((prev) =>
            prev.map((o) => (o.order_id === updated.order_id ? updated : o)),
          );
        } catch {
          // ignore
        }
      };
      sources.push(es);
    }

    return () => {
      sources.forEach((s) => s.close());
    };
  }, [user, activeOrderIds]);

  const handleCancel = async (orderId: string) => {
    try {
      const res = await apiFetch<{ order: OrderData }>(`/api/orders/${orderId}/cancel`, {
        method: 'POST',
        body: JSON.stringify({ reason: 'Cancelled by customer from Orders page.' }),
      });
      setOrders((prev) => prev.map((o) => (o.order_id === orderId ? res.order : o)));
      showToast('Order cancelled.', 'info');
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Cannot cancel order.', 'error');
    }
  };

  if (!user) {
    return (
      <div className="mx-auto max-w-xl px-4 py-16 text-center">
        <div className="rounded-3xl border border-orange-100 bg-white p-10">
          <Package className="mx-auto h-10 w-10 text-[#FC8019]" />
          <h1 className="mt-4 text-xl font-black">Sign in to track your orders</h1>
          <Link
            href="/auth"
            className="mt-5 inline-block rounded-xl bg-[#FC8019] px-6 py-2.5 text-sm font-bold text-white"
          >
            Sign in
          </Link>
        </div>
      </div>
    );
  }

  return (
    <div className="mx-auto max-w-5xl px-4 py-8 sm:px-6">
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-3xl font-black text-[#171717]">Your Orders</h1>
          <p className="text-sm text-neutral-500">
            Live Server-Sent Events (SSE) tracking simulator updates automatically
          </p>
        </div>
        <button
          onClick={() => void loadOrders()}
          className="inline-flex items-center gap-1.5 rounded-xl border border-orange-200 bg-white px-3.5 py-2 text-xs font-bold text-[#171717] hover:bg-orange-50"
        >
          <RefreshCw className="h-3.5 w-3.5" /> Refresh
        </button>
      </div>

      {loading ? (
        <div className="mt-8 text-center text-sm text-neutral-500">Loading orders…</div>
      ) : orders.length === 0 ? (
        <div className="mt-8 rounded-3xl border border-orange-100 bg-white p-12 text-center">
          <Package className="mx-auto h-12 w-12 text-orange-300" />
          <p className="mt-3 text-lg font-bold">No orders yet</p>
          <Link
            href="/genie"
            className="mt-5 inline-block rounded-xl bg-[#FC8019] px-6 py-2.5 text-sm font-bold text-white"
          >
            Order with Genie AI
          </Link>
        </div>
      ) : (
        <div className="mt-6 space-y-6">
          {orders.map((order) => (
            <div
              key={order.order_id}
              className="rounded-3xl border border-orange-100 bg-white p-6 shadow-sm"
            >
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div>
                  <span className="font-mono text-xs text-neutral-400">#{order.order_id}</span>
                  <h2 className="text-xl font-extrabold text-[#171717]">
                    {order.restaurant.name}{' '}
                    <span className="text-sm font-semibold text-neutral-400">
                      · {order.restaurant.city}
                    </span>
                  </h2>
                  <p className="mt-1 flex flex-wrap items-center gap-3 text-xs text-neutral-500">
                    <span className="flex items-center gap-1">
                      <Clock className="h-3.5 w-3.5 text-[#FC8019]" /> ETA {order.eta_minutes} mins
                    </span>
                    <span className="flex items-center gap-1">
                      <MapPin className="h-3.5 w-3.5 text-[#FC8019]" /> {order.delivery_address}
                    </span>
                  </p>
                </div>

                <div className="flex flex-col items-end gap-2">
                  <span className="rounded-full bg-orange-50 px-3 py-1 text-xs font-bold text-[#FC8019] ring-1 ring-orange-200">
                    {order.current_stage}
                  </span>
                  <span className="text-lg font-black text-[#171717]">₹{order.total_amount}</span>
                </div>
              </div>

              <div className="mt-5">
                <OrderStepper status={order.status} />
              </div>

              <div className="mt-6 grid gap-4 border-t border-orange-50 pt-4 md:grid-cols-2">
                <div>
                  <h3 className="text-xs font-bold uppercase text-neutral-400">Items</h3>
                  <ul className="mt-2 space-y-1 text-sm">
                    {order.items.map((item, idx) => (
                      <li key={idx} className="flex justify-between text-neutral-700">
                        <span>
                          {item.quantity} × {item.dish_name}
                        </span>
                        <span className="font-semibold">₹{item.total_price}</span>
                      </li>
                    ))}
                  </ul>
                </div>

                <div>
                  <h3 className="text-xs font-bold uppercase text-neutral-400">Status History</h3>
                  <ul className="mt-2 space-y-1.5 text-xs">
                    {order.status_history.map((h, idx) => (
                      <li key={idx} className="flex justify-between gap-2 text-neutral-600">
                        <span>
                          <strong className="text-[#171717]">{h.label}</strong>
                          {h.note ? ` — ${h.note}` : ''}
                        </span>
                        <span className="shrink-0 text-neutral-400">
                          {new Date(h.timestamp).toLocaleTimeString()}
                        </span>
                      </li>
                    ))}
                  </ul>
                </div>
              </div>

              {order.cancellable && (
                <div className="mt-4 flex justify-end border-t border-orange-50 pt-3">
                  <button
                    onClick={() => void handleCancel(order.order_id)}
                    className="inline-flex items-center gap-1.5 rounded-xl border border-red-200 px-3.5 py-2 text-xs font-bold text-red-600 hover:bg-red-50"
                  >
                    <XCircle className="h-4 w-4" /> Cancel Order
                  </button>
                </div>
              )}
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
