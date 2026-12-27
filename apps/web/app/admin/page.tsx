'use client';

import React, { useEffect, useState } from 'react';
import { AlertOctagon, Shield, Store, Users, Package } from 'lucide-react';
import { apiFetch } from '@/lib/api';
import { useApp } from '@/components/AppProvider';

interface AdminStats {
  restaurants: number;
  dishes: number;
  users: number;
  orders: number;
  activeOrders: number;
  revenue: number;
}

interface AdminRestaurant {
  id: string;
  name: string;
  city: string;
  cuisine: string;
  isOpen: boolean;
  rating: number;
  dishCount: number;
  orderCount: number;
  injectionFlagged: boolean;
  injectionMatches: string[];
}

export default function AdminPage() {
  const { user, showToast } = useApp();
  const [stats, setStats] = useState<AdminStats | null>(null);
  const [restaurants, setRestaurants] = useState<AdminRestaurant[]>([]);
  const [flagged, setFlagged] = useState<
    Array<{ id: string; name: string; city: string; rawDescription: string; matches: string[] }>
  >([]);
  const [tab, setTab] = useState<'restaurants' | 'security'>('restaurants');

  useEffect(() => {
    if (!user || user.role !== 'ADMIN') return;
    apiFetch<{ stats: AdminStats }>('/api/admin/overview')
      .then((r) => setStats(r.stats))
      .catch(() => undefined);
    apiFetch<{ restaurants: AdminRestaurant[] }>('/api/admin/restaurants')
      .then((r) => setRestaurants(r.restaurants))
      .catch(() => undefined);
    apiFetch<{ flagged: typeof flagged }>('/api/admin/security-audit')
      .then((r) => setFlagged(r.flagged))
      .catch(() => undefined);
  }, [user]);

  const toggleOpen = async (id: string, isOpen: boolean) => {
    try {
      await apiFetch(`/api/admin/restaurants/${id}`, {
        method: 'PATCH',
        body: JSON.stringify({ isOpen: !isOpen }),
      });
      setRestaurants((prev) =>
        prev.map((r) => (r.id === id ? { ...r, isOpen: !isOpen } : r)),
      );
      showToast(`Restaurant ${id} marked ${!isOpen ? 'OPEN' : 'CLOSED'}.`, 'success');
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Update failed.', 'error');
    }
  };

  if (!user || user.role !== 'ADMIN') {
    return (
      <div className="mx-auto max-w-xl px-4 py-16 text-center">
        <div className="rounded-3xl border border-red-100 bg-white p-10">
          <Shield className="mx-auto h-10 w-10 text-red-500" />
          <h1 className="mt-4 text-xl font-black">Admin Access Required</h1>
          <p className="mt-2 text-sm text-neutral-500">
            Sign in with the seeded admin account to manage restaurants and view prompt-injection audits.
          </p>
        </div>
      </div>
    );
  }

  return (
    <div className="mx-auto max-w-7xl px-4 py-8 sm:px-6 lg:px-8">
      <h1 className="text-3xl font-black text-[#171717]">Admin Dashboard</h1>
      <p className="text-sm text-neutral-500">
        Monitor orders, control restaurant availability, and audit prompt-injection attempts.
      </p>

      {stats && (
        <div className="mt-6 grid grid-cols-2 gap-4 md:grid-cols-3 lg:grid-cols-6">
          {[
            { label: 'Restaurants', value: stats.restaurants, icon: Store },
            { label: 'Dishes', value: stats.dishes, icon: Package },
            { label: 'Users', value: stats.users, icon: Users },
            { label: 'Total Orders', value: stats.orders, icon: Package },
            { label: 'Active Orders', value: stats.activeOrders, icon: Package },
            { label: 'Revenue', value: `₹${stats.revenue}`, icon: Shield },
          ].map((k) => (
            <div
              key={k.label}
              className="rounded-2xl border border-orange-100 bg-white p-4 shadow-sm"
            >
              <p className="text-xs font-semibold uppercase text-neutral-400">{k.label}</p>
              <p className="mt-1 text-2xl font-black text-[#171717]">{k.value}</p>
            </div>
          ))}
        </div>
      )}

      <div className="mt-8 flex gap-2">
        <button
          onClick={() => setTab('restaurants')}
          className={`rounded-xl px-4 py-2 text-sm font-bold ${
            tab === 'restaurants'
              ? 'bg-[#FC8019] text-white'
              : 'border border-orange-100 bg-white text-neutral-600'
          }`}
        >
          Restaurants ({restaurants.length})
        </button>
        <button
          onClick={() => setTab('security')}
          className={`rounded-xl px-4 py-2 text-sm font-bold ${
            tab === 'security'
              ? 'bg-red-600 text-white'
              : 'border border-red-100 bg-white text-red-600'
          }`}
        >
          Prompt Injection Audit ({flagged.length})
        </button>
      </div>

      {tab === 'restaurants' ? (
        <div className="mt-4 overflow-x-auto rounded-2xl border border-orange-100 bg-white shadow-sm">
          <table className="w-full text-left text-xs">
            <thead className="bg-orange-50/70 text-[11px] uppercase text-neutral-500">
              <tr>
                <th className="px-4 py-3">ID</th>
                <th className="px-4 py-3">Restaurant</th>
                <th className="px-4 py-3">City</th>
                <th className="px-4 py-3">Cuisine</th>
                <th className="px-4 py-3">Dishes</th>
                <th className="px-4 py-3">Safety</th>
                <th className="px-4 py-3">Status</th>
                <th className="px-4 py-3">Action</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-orange-50">
              {restaurants.map((r) => (
                <tr key={r.id} className="hover:bg-orange-50/30">
                  <td className="px-4 py-3 font-mono font-bold">{r.id}</td>
                  <td className="px-4 py-3 font-bold text-[#171717]">{r.name}</td>
                  <td className="px-4 py-3">{r.city}</td>
                  <td className="px-4 py-3">{r.cuisine}</td>
                  <td className="px-4 py-3">{r.dishCount}</td>
                  <td className="px-4 py-3">
                    {r.injectionFlagged ? (
                      <span className="rounded-full bg-red-50 px-2 py-0.5 text-[10px] font-bold text-red-700">
                        Sanitized
                      </span>
                    ) : (
                      <span className="rounded-full bg-emerald-50 px-2 py-0.5 text-[10px] font-bold text-emerald-700">
                        Clean
                      </span>
                    )}
                  </td>
                  <td className="px-4 py-3">
                    <span
                      className={`rounded-full px-2 py-0.5 text-[10px] font-bold ${
                        r.isOpen ? 'bg-emerald-100 text-emerald-800' : 'bg-red-100 text-red-800'
                      }`}
                    >
                      {r.isOpen ? 'OPEN' : 'CLOSED'}
                    </span>
                  </td>
                  <td className="px-4 py-3">
                    <button
                      onClick={() => void toggleOpen(r.id, r.isOpen)}
                      className="rounded-lg border border-orange-200 px-2.5 py-1 font-bold text-[#FC8019] hover:bg-orange-50"
                    >
                      {r.isOpen ? 'Close' : 'Open'}
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : (
        <div className="mt-4 space-y-3">
          {flagged.map((item) => (
            <div
              key={item.id}
              className="rounded-2xl border border-red-200 bg-white p-5 shadow-sm"
            >
              <div className="flex items-center gap-2 text-red-700">
                <AlertOctagon className="h-4 w-4" />
                <span className="font-mono text-xs font-bold">{item.id}</span>
                <span className="font-bold">{item.name}</span>
                <span className="text-xs text-neutral-400">({item.city})</span>
              </div>
              <p className="mt-2 rounded-lg bg-red-50 p-3 font-mono text-xs text-red-900">
                Raw: {item.rawDescription}
              </p>
              <p className="mt-2 text-xs text-emerald-700">
                <strong>Detected &amp; neutralized patterns:</strong> {item.matches.join(' | ')}
              </p>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
