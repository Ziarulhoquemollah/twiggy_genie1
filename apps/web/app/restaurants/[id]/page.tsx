'use client';

import React, { use, useEffect, useState } from 'react';
import Link from 'next/link';
import {
  AlertTriangle,
  ArrowLeft,
  Clock,
  MapPin,
  Plus,
  Search,
  ShoppingBag,
  Star,
} from 'lucide-react';
import {
  ApiError,
  apiFetch,
  type CartData,
  type DishItem,
  type RestaurantSummary,
} from '@/lib/api';
import { useApp } from '@/components/AppProvider';
import { cuisineEmoji, cuisineGradient, DietBadge, SpiceMeter } from '@/components/FoodBadges';

export default function RestaurantDetailPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = use(params);
  const { user, setCartDirect, showToast } = useApp();
  const [restaurant, setRestaurant] = useState<RestaurantSummary | null>(null);
  const [menu, setMenu] = useState<DishItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState('');
  const [vegFilter, setVegFilter] = useState<'all' | 'veg' | 'jain' | 'egg' | 'nonveg'>('all');
  const [addingId, setAddingId] = useState<string | null>(null);
  const [replacePrompt, setReplacePrompt] = useState<{ dishId: string; message: string } | null>(
    null,
  );

  useEffect(() => {
    setLoading(true);
    apiFetch<{ restaurant: RestaurantSummary; menu: DishItem[] }>(
      `/api/restaurants/${encodeURIComponent(id)}/menu?include_ineligible=true`,
    )
      .then((res) => {
        setRestaurant(res.restaurant);
        setMenu(res.menu);
      })
      .catch((err) => showToast(err instanceof Error ? err.message : 'Restaurant not found', 'error'))
      .finally(() => setLoading(false));
  }, [id, showToast, user?.id]);

  const handleAdd = async (dishId: string, replaceCart = false) => {
    if (!user) {
      showToast('Please sign in first to add dishes to your cart.', 'info');
      return;
    }
    setAddingId(dishId);
    try {
      const updated = await apiFetch<CartData>('/api/cart/add', {
        method: 'POST',
        body: JSON.stringify({ dish_id: dishId, quantity: 1, replace_cart: replaceCart }),
      });
      setCartDirect(updated);
      setReplacePrompt(null);
      showToast('Added to cart!', 'success');
    } catch (err) {
      if (err instanceof ApiError && err.code === 'MULTI_RESTAURANT_CONFLICT') {
        setReplacePrompt({ dishId, message: err.message });
      } else {
        showToast(err instanceof Error ? err.message : 'Could not add dish.', 'error');
      }
    } finally {
      setAddingId(null);
    }
  };

  if (loading) {
    return (
      <div className="mx-auto max-w-5xl px-4 py-12 text-center text-sm text-neutral-500">
        Loading menu…
      </div>
    );
  }

  if (!restaurant) {
    return (
      <div className="mx-auto max-w-5xl px-4 py-12 text-center">
        <p className="text-lg font-bold">Restaurant not found.</p>
        <Link href="/dashboard" className="mt-3 inline-block text-sm font-bold text-[#FC8019]">
          ← Back to Explore
        </Link>
      </div>
    );
  }

  const filtered = menu.filter((d) => {
    if (search && !d.name.toLowerCase().includes(search.toLowerCase())) return false;
    if (vegFilter === 'veg' && d.veg_type !== 'veg') return false;
    if (vegFilter === 'jain' && !d.jain_friendly) return false;
    if (vegFilter === 'egg' && d.veg_type !== 'egg') return false;
    if (vegFilter === 'nonveg' && d.veg_type !== 'nonveg') return false;
    return true;
  });

  return (
    <div className="mx-auto max-w-5xl px-4 py-8 sm:px-6">
      <Link
        href="/dashboard"
        className="mb-4 inline-flex items-center gap-1 text-sm font-semibold text-neutral-500 hover:text-[#FC8019]"
      >
        <ArrowLeft className="h-4 w-4" /> Back to restaurants
      </Link>

      {/* Hero card */}
      <div className="overflow-hidden rounded-3xl border border-orange-100 bg-white shadow-sm">
        <div
          className={`flex h-44 items-center justify-between bg-gradient-to-br px-8 ${cuisineGradient(
            restaurant.cuisine,
          )} ${!restaurant.accepting_orders ? 'grayscale' : ''}`}
        >
          <div className="text-white drop-shadow">
            <span className="rounded-lg bg-black/40 px-2.5 py-1 text-xs font-bold backdrop-blur-sm">
              {restaurant.id} · {restaurant.cuisine}
            </span>
            <h1 className="mt-2 text-3xl font-black sm:text-4xl">{restaurant.name}</h1>
            <p className="mt-1 max-w-xl text-sm text-white/95">{restaurant.description}</p>
          </div>
          <span className="hidden text-8xl drop-shadow-lg sm:block">
            {cuisineEmoji(restaurant.cuisine)}
          </span>
        </div>

        <div className="flex flex-wrap items-center gap-4 px-6 py-4 text-sm">
          <span className="inline-flex items-center gap-1 rounded-lg bg-emerald-600 px-2.5 py-1 text-xs font-bold text-white">
            <Star className="h-3.5 w-3.5 fill-white" />
            {restaurant.rating.toFixed(1)}
          </span>
          <span className="flex items-center gap-1 font-medium text-neutral-700">
            <Clock className="h-4 w-4 text-[#FC8019]" />
            {restaurant.eta_minutes} mins ETA
          </span>
          <span className="flex items-center gap-1 font-medium text-neutral-700">
            <MapPin className="h-4 w-4 text-[#FC8019]" />
            {restaurant.city} ({restaurant.distance_km.toFixed(1)} km)
          </span>
          <span className="text-neutral-500">Hours: {restaurant.open_hours} IST</span>
          {restaurant.accepting_orders ? (
            <span className="ml-auto rounded-full bg-emerald-50 px-3 py-1 text-xs font-bold text-emerald-700 ring-1 ring-emerald-200">
              ● Accepting Orders
            </span>
          ) : (
            <span className="ml-auto rounded-full bg-red-50 px-3 py-1 text-xs font-bold text-red-700 ring-1 ring-red-200">
              ● Currently Closed
            </span>
          )}
        </div>
      </div>

      {!restaurant.accepting_orders && (
        <div className="mt-4 flex items-center gap-2 rounded-2xl border border-red-200 bg-red-50 px-4 py-3 text-sm font-medium text-red-700">
          <AlertTriangle className="h-4 w-4 shrink-0" />
          {restaurant.availability_reason || 'This restaurant is currently closed and cannot accept orders.'}
        </div>
      )}

      {/* Search & Menu Filters */}
      <div className="mt-6 flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div className="relative flex-1 sm:max-w-sm">
          <Search className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-neutral-400" />
          <input
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search dishes in menu..."
            className="w-full rounded-xl border border-orange-100 bg-white py-2.5 pl-9 pr-3 text-sm outline-none focus:border-[#FC8019]"
          />
        </div>
        <div className="flex flex-wrap gap-2">
          {(['all', 'veg', 'jain', 'egg', 'nonveg'] as const).map((f) => (
            <button
              key={f}
              onClick={() => setVegFilter(f)}
              className={`rounded-full px-3.5 py-1.5 text-xs font-bold uppercase transition ${
                vegFilter === f
                  ? 'bg-[#FC8019] text-white'
                  : 'border border-orange-100 bg-white text-neutral-600'
              }`}
            >
              {f}
            </button>
          ))}
        </div>
      </div>

      {/* Menu items */}
      <div className="mt-6 grid gap-4 sm:grid-cols-2">
        {filtered.map((dish) => {
          const blocked = user && dish.eligible_for_user === false;
          return (
            <div
              key={dish.id}
              className={`flex flex-col rounded-2xl border bg-white p-5 shadow-sm transition ${
                blocked ? 'border-red-100 bg-red-50/20 opacity-85' : 'border-orange-100 hover:border-orange-200'
              }`}
            >
              <div className="flex items-start justify-between gap-3">
                <div className="min-w-0">
                  <div className="flex items-center gap-2">
                    <DietBadge vegType={dish.veg_type} jainFriendly={dish.jain_friendly} />
                    <span className="text-[11px] font-semibold text-neutral-400">{dish.id}</span>
                  </div>
                  <h3 className="mt-2 text-base font-bold text-[#171717]">{dish.name}</h3>
                  <div className="mt-1 flex flex-wrap items-center gap-3 text-xs text-neutral-500">
                    <SpiceMeter level={dish.spice_level} />
                    <span>Prep {dish.prep_minutes}m · ETA {dish.eta_minutes}m</span>
                    <span className="flex items-center gap-0.5 font-semibold text-emerald-700">
                      <Star className="h-3 w-3 fill-emerald-600 text-emerald-600" />
                      {dish.rating}
                    </span>
                  </div>
                  {dish.allergens.length > 0 && (
                    <div className="mt-2 flex flex-wrap gap-1">
                      {dish.allergens.map((a) => (
                        <span
                          key={a}
                          className="rounded-md bg-amber-50 px-2 py-0.5 text-[10px] font-bold uppercase text-amber-800 ring-1 ring-amber-200"
                        >
                          {a.replace('_', ' ')}
                        </span>
                      ))}
                    </div>
                  )}
                  {blocked && dish.safety_warnings && dish.safety_warnings.length > 0 && (
                    <p className="mt-2 text-xs font-semibold text-red-600">
                      ⚠ {dish.safety_warnings[0]}
                    </p>
                  )}
                </div>

                <div className="flex shrink-0 flex-col items-end gap-2">
                  <span className="text-lg font-black text-[#171717]">₹{dish.price}</span>
                  <button
                    disabled={addingId === dish.id || !restaurant.accepting_orders}
                    onClick={() => void handleAdd(dish.id)}
                    className={`inline-flex items-center gap-1 rounded-xl px-3.5 py-2 text-xs font-bold transition ${
                      blocked || !restaurant.accepting_orders
                        ? 'bg-neutral-200 text-neutral-500 hover:bg-neutral-300'
                        : 'bg-[#FC8019] text-white shadow-sm hover:bg-[#e06b0a]'
                    }`}
                  >
                    <Plus className="h-3.5 w-3.5" />
                    {addingId === dish.id ? 'Adding…' : 'Add'}
                  </button>
                </div>
              </div>
            </div>
          );
        })}
      </div>

      {/* Multi-restaurant replacement confirmation modal */}
      {replacePrompt && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4">
          <div className="max-w-md rounded-2xl bg-white p-6 shadow-2xl">
            <div className="flex items-center gap-2 text-[#FC8019]">
              <ShoppingBag className="h-5 w-5" />
              <h3 className="text-lg font-extrabold text-[#171717]">Replace current cart?</h3>
            </div>
            <p className="mt-2 text-sm text-neutral-600">{replacePrompt.message}</p>
            <div className="mt-5 flex justify-end gap-2">
              <button
                onClick={() => setReplacePrompt(null)}
                className="rounded-xl border border-neutral-200 px-4 py-2 text-sm font-semibold text-neutral-700"
              >
                Cancel
              </button>
              <button
                onClick={() => void handleAdd(replacePrompt.dishId, true)}
                className="rounded-xl bg-[#FC8019] px-4 py-2 text-sm font-bold text-white"
              >
                Clear Cart &amp; Add
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
