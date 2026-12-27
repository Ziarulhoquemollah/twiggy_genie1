'use client';

import React, { useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import {
  AlertTriangle,
  Clock,
  MapPin,
  Minus,
  Plus,
  ShieldCheck,
  ShoppingBag,
  Trash2,
} from 'lucide-react';
import { apiFetch, type CartData, type OrderData } from '@/lib/api';
import { useApp } from '@/components/AppProvider';
import { DietBadge } from '@/components/FoodBadges';

interface PreviewState {
  confirmation_id: string;
  confirmation_expires_at: string;
  subtotal: number;
  delivery_fee: number;
  total_amount: number;
  eta_minutes: number;
  delivery_address: string;
  requires_high_value_confirmation: boolean;
  warnings: string[];
}

export default function CartPage() {
  const router = useRouter();
  const { user, cart, setCartDirect, refreshCart, showToast } = useApp();
  const [busyId, setBusyId] = useState<string | null>(null);
  const [preview, setPreview] = useState<PreviewState | null>(null);
  const [highValueAck, setHighValueAck] = useState(false);
  const [placing, setPlacing] = useState(false);

  if (!user) {
    return (
      <div className="mx-auto max-w-xl px-4 py-16 text-center">
        <div className="rounded-3xl border border-orange-100 bg-white p-10 shadow-sm">
          <ShoppingBag className="mx-auto h-10 w-10 text-[#FC8019]" />
          <h1 className="mt-4 text-xl font-black">Sign in to view your cart</h1>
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

  const updateQty = async (itemId: string, qty: number) => {
    setBusyId(itemId);
    setPreview(null);
    try {
      const updated = await apiFetch<CartData>('/api/cart/update', {
        method: 'PUT',
        body: JSON.stringify({ item_id: itemId, quantity: qty }),
      });
      setCartDirect(updated);
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Failed to update cart.', 'error');
    } finally {
      setBusyId(null);
    }
  };

  const removeItem = async (itemId: string) => {
    setBusyId(itemId);
    setPreview(null);
    try {
      const updated = await apiFetch<CartData>(`/api/cart/remove/${itemId}`, {
        method: 'DELETE',
      });
      setCartDirect(updated);
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Failed to remove item.', 'error');
    } finally {
      setBusyId(null);
    }
  };

  const clearAll = async () => {
    setPreview(null);
    try {
      const updated = await apiFetch<CartData>('/api/cart/clear', { method: 'DELETE' });
      setCartDirect(updated);
      showToast('Cart cleared.', 'info');
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Failed to clear cart.', 'error');
    }
  };

  const requestPreview = async () => {
    try {
      const res = await apiFetch<PreviewState>('/api/orders/preview', { method: 'POST' });
      setPreview(res);
      setHighValueAck(false);
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Could not preview order.', 'error');
    }
  };

  const confirmPlace = async () => {
    if (!preview) return;
    setPlacing(true);
    try {
      await apiFetch<{ order: OrderData }>('/api/orders/place', {
        method: 'POST',
        body: JSON.stringify({
          confirmation_id: preview.confirmation_id,
          confirm_high_value: preview.requires_high_value_confirmation ? highValueAck : undefined,
        }),
      });
      setPreview(null);
      await refreshCart();
      showToast('Order placed! Tracking live updates…', 'success');
      router.push('/orders');
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Order failed.', 'error');
      setPreview(null);
    } finally {
      setPlacing(false);
    }
  };

  if (!cart || cart.items.length === 0) {
    return (
      <div className="mx-auto max-w-2xl px-4 py-16 text-center">
        <div className="rounded-3xl border border-orange-100 bg-white p-12 shadow-sm">
          <ShoppingBag className="mx-auto h-12 w-12 text-orange-300" />
          <h1 className="mt-4 text-2xl font-black text-[#171717]">Your cart is empty</h1>
          <p className="mt-2 text-sm text-neutral-500">
            Browse restaurants or ask Genie AI to build a safe meal for you.
          </p>
          <div className="mt-6 flex justify-center gap-3">
            <Link
              href="/dashboard"
              className="rounded-xl border border-orange-200 px-5 py-2.5 text-sm font-bold text-[#171717]"
            >
              Explore Food
            </Link>
            <Link
              href="/genie"
              className="rounded-xl bg-[#FC8019] px-5 py-2.5 text-sm font-bold text-white"
            >
              Ask Genie AI
            </Link>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="mx-auto max-w-5xl px-4 py-8 sm:px-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-3xl font-black text-[#171717]">Your Cart</h1>
          <p className="text-sm text-neutral-500">
            From <strong className="text-[#FC8019]">{cart.restaurant?.name}</strong> ·{' '}
            {cart.restaurant?.city}
          </p>
        </div>
        <button
          onClick={() => void clearAll()}
          className="inline-flex items-center gap-1.5 rounded-xl border border-red-200 px-3.5 py-2 text-xs font-bold text-red-600 transition hover:bg-red-50"
        >
          <Trash2 className="h-3.5 w-3.5" /> Clear Cart
        </button>
      </div>

      <div className="mt-6 grid gap-6 lg:grid-cols-[1fr_360px]">
        <div className="space-y-3">
          {cart.items.map((item) => (
            <div
              key={item.item_id}
              className="flex flex-wrap items-center justify-between gap-4 rounded-2xl border border-orange-100 bg-white p-5 shadow-sm"
            >
              <div className="min-w-0 flex-1">
                <div className="flex items-center gap-2">
                  <DietBadge vegType={item.veg_type} jainFriendly={item.jain_friendly} />
                  <span className="text-xs text-neutral-400">{item.dish_id}</span>
                </div>
                <h3 className="mt-1.5 text-base font-bold text-[#171717]">{item.dish_name}</h3>
                <p className="text-xs text-neutral-500">
                  ₹{item.unit_price} each · Prep {item.prep_minutes}m
                  {item.allergens.length > 0 && ` · Contains: ${item.allergens.join(', ')}`}
                </p>
              </div>

              <div className="flex items-center gap-4">
                <div className="flex items-center rounded-xl border border-orange-200 bg-[#FFF9F2]">
                  <button
                    disabled={busyId === item.item_id}
                    onClick={() => void updateQty(item.item_id, item.quantity - 1)}
                    className="p-2 text-[#FC8019] hover:bg-orange-100"
                    aria-label="Decrease quantity"
                  >
                    <Minus className="h-4 w-4" />
                  </button>
                  <span className="min-w-8 text-center text-sm font-bold">{item.quantity}</span>
                  <button
                    disabled={busyId === item.item_id}
                    onClick={() => void updateQty(item.item_id, item.quantity + 1)}
                    className="p-2 text-[#FC8019] hover:bg-orange-100"
                    aria-label="Increase quantity"
                  >
                    <Plus className="h-4 w-4" />
                  </button>
                </div>
                <span className="min-w-16 text-right text-base font-black">
                  ₹{item.total_price}
                </span>
                <button
                  onClick={() => void removeItem(item.item_id)}
                  className="text-neutral-400 hover:text-red-500"
                  title="Remove"
                >
                  <Trash2 className="h-4 w-4" />
                </button>
              </div>
            </div>
          ))}
        </div>

        <aside className="h-fit rounded-3xl border border-orange-100 bg-white p-6 shadow-sm">
          <h2 className="text-lg font-extrabold text-[#171717]">Bill Summary</h2>

          <div className="mt-4 space-y-2.5 text-sm">
            <div className="flex justify-between text-neutral-600">
              <span>Item subtotal</span>
              <span className="font-semibold text-[#171717]">₹{cart.subtotal}</span>
            </div>
            <div className="flex justify-between text-neutral-600">
              <span>Delivery fee ({cart.distance_km.toFixed(1)} km)</span>
              <span className="font-semibold text-[#171717]">
                {cart.delivery_fee === 0 ? 'FREE' : `₹${cart.delivery_fee}`}
              </span>
            </div>
            {cart.free_delivery_shortfall > 0 && (
              <p className="rounded-lg bg-emerald-50 px-3 py-1.5 text-xs font-medium text-emerald-700">
                Add ₹{cart.free_delivery_shortfall} more for free delivery!
              </p>
            )}
            <div className="flex justify-between border-t border-orange-100 pt-3 text-lg font-black">
              <span>To Pay</span>
              <span>₹{cart.total_amount}</span>
            </div>
          </div>

          <div className="mt-4 space-y-2 rounded-2xl bg-[#FFF9F2] p-3.5 text-xs text-neutral-700">
            <div className="flex items-center gap-2">
              <Clock className="h-4 w-4 text-[#FC8019]" />
              <span>Estimated Delivery: <strong>{cart.eta_minutes} mins</strong></span>
            </div>
            <div className="flex items-center gap-2">
              <MapPin className="h-4 w-4 text-[#FC8019]" />
              <span className="truncate">{cart.delivery_address}</span>
            </div>
          </div>

          {cart.exceeds_budget && (
            <div className="mt-3 flex items-start gap-2 rounded-xl border border-amber-200 bg-amber-50 p-3 text-xs font-semibold text-amber-800">
              <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />
              Total exceeds your default budget of ₹{cart.budget}.
            </div>
          )}

          {!preview ? (
            <button
              onClick={() => void requestPreview()}
              className="mt-5 w-full rounded-xl bg-[#FC8019] py-3 text-sm font-bold text-white shadow-md shadow-orange-200 transition hover:bg-[#e06b0a]"
            >
              Preview Order &amp; Generate Confirmation ID
            </button>
          ) : (
            <div className="mt-5 space-y-3 rounded-2xl border border-emerald-200 bg-emerald-50 p-4">
              <div className="flex items-center gap-2 text-xs font-bold text-emerald-800">
                <ShieldCheck className="h-4 w-4" />
                Verified Order Preview
              </div>
              <p className="break-all font-mono text-[10px] text-emerald-700">
                ID: {preview.confirmation_id}
              </p>

              {preview.requires_high_value_confirmation && (
                <label className="flex cursor-pointer items-start gap-2 rounded-xl border border-amber-300 bg-amber-50 p-2.5 text-xs font-semibold text-amber-900">
                  <input
                    type="checkbox"
                    checked={highValueAck}
                    onChange={(e) => setHighValueAck(e.target.checked)}
                    className="mt-0.5 accent-[#FC8019]"
                  />
                  <span>
                    I explicitly confirm placing this high-value order above ₹2,000 (₹
                    {preview.total_amount}).
                  </span>
                </label>
              )}

              <button
                disabled={placing || (preview.requires_high_value_confirmation && !highValueAck)}
                onClick={() => void confirmPlace()}
                className="w-full rounded-xl bg-emerald-600 py-2.5 text-sm font-bold text-white transition hover:bg-emerald-700 disabled:opacity-50"
              >
                {placing ? 'Placing order…' : `Yes, Place Order (₹${preview.total_amount})`}
              </button>
            </div>
          )}

          <p className="mt-3 text-center text-[11px] text-neutral-400">
            Single-restaurant policy · Prices always revalidated from PostgreSQL
          </p>
        </aside>
      </div>
    </div>
  );
}
