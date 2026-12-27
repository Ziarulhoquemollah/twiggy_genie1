'use client';

import React, { use, useCallback, useEffect, useState } from 'react';
import { Users } from 'lucide-react';
import { apiFetch } from '@/lib/api';
import { useApp } from '@/components/AppProvider';

interface GroupOrderData {
  code: string;
  title: string;
  owner: { name: string; city: string };
  items: Array<{
    id: string;
    guestName: string;
    dishId: string;
    dishName: string;
    quantity: number;
    unitPrice: number;
  }>;
}

export default function GroupOrderPage({ params }: { params: Promise<{ code: string }> }) {
  const { code } = use(params);
  const { showToast } = useApp();
  const [group, setGroup] = useState<GroupOrderData | null>(null);
  const [subtotal, setSubtotal] = useState(0);
  const [guestName, setGuestName] = useState('');
  const [dishId, setDishId] = useState('D0001');
  const [quantity, setQuantity] = useState(1);

  const load = useCallback(() => {
    apiFetch<{ group: GroupOrderData; subtotal: number }>(`/api/group/${code}`)
      .then((res) => {
        setGroup(res.group);
        setSubtotal(res.subtotal);
      })
      .catch(() => setGroup(null));
  }, [code]);

  useEffect(() => {
    load();
  }, [load]);

  const join = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      await apiFetch(`/api/group/${code}/join`, {
        method: 'POST',
        body: JSON.stringify({ guestName, dishId, quantity }),
      });
      setGuestName('');
      load();
      showToast('Item added to group order!', 'success');
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Failed to add item.', 'error');
    }
  };

  if (!group) {
    return (
      <div className="mx-auto max-w-xl px-4 py-16 text-center text-sm text-neutral-500">
        Group order not found or loading…
      </div>
    );
  }

  return (
    <div className="mx-auto max-w-3xl px-4 py-10">
      <div className="rounded-3xl border border-orange-100 bg-white p-8 shadow-sm">
        <div className="flex items-center gap-2 text-[#FC8019]">
          <Users className="h-6 w-6" />
          <span className="font-mono text-xs font-bold">GROUP #{group.code}</span>
        </div>
        <h1 className="mt-2 text-2xl font-black">{group.title}</h1>
        <p className="text-sm text-neutral-500">
          Hosted by {group.owner.name} ({group.owner.city})
        </p>

        <form onSubmit={join} className="mt-6 grid gap-2 sm:grid-cols-4">
          <input
            required
            value={guestName}
            onChange={(e) => setGuestName(e.target.value)}
            placeholder="Your name"
            className="rounded-xl border border-neutral-200 px-3 py-2 text-sm"
          />
          <input
            required
            value={dishId}
            onChange={(e) => setDishId(e.target.value)}
            placeholder="Dish ID (e.g. D0001)"
            className="rounded-xl border border-neutral-200 px-3 py-2 text-sm"
          />
          <input
            type="number"
            min={1}
            max={10}
            value={quantity}
            onChange={(e) => setQuantity(Number(e.target.value))}
            className="rounded-xl border border-neutral-200 px-3 py-2 text-sm"
          />
          <button
            type="submit"
            className="rounded-xl bg-[#FC8019] px-4 py-2 text-sm font-bold text-white"
          >
            + Add Item
          </button>
        </form>

        <div className="mt-6 divide-y divide-orange-50">
          {group.items.map((item) => (
            <div key={item.id} className="flex justify-between py-3 text-sm">
              <span>
                <strong>{item.guestName}</strong>: {item.quantity} × {item.dishName} ({item.dishId})
              </span>
              <span className="font-bold">₹{item.unitPrice * item.quantity}</span>
            </div>
          ))}
        </div>

        <div className="mt-4 flex justify-between border-t border-orange-100 pt-4 text-lg font-black">
          <span>Group Subtotal</span>
          <span>₹{subtotal}</span>
        </div>
      </div>
    </div>
  );
}
