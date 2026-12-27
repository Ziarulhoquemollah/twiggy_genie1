'use client';

import React, { Suspense, useCallback, useEffect, useState } from 'react';
import Link from 'next/link';
import { useSearchParams } from 'next/navigation';
import { Clock, Search, SlidersHorizontal, Sparkles } from 'lucide-react';
import {
  apiFetch,
  SUPPORTED_CITIES,
  SUPPORTED_CUISINES,
  type DishItem,
  type OrderData,
  type RestaurantSummary,
} from '@/lib/api';
import { useApp } from '@/components/AppProvider';
import { cuisineEmoji, DietBadge, SpiceMeter } from '@/components/FoodBadges';
import { RestaurantCard } from '@/components/RestaurantCard';

function DashboardContent() {
  const params = useSearchParams();
  const { user, refreshCart, showToast } = useApp();

  const [city, setCity] = useState(params?.get('city') || user?.city || '');
  const [cuisine, setCuisine] = useState(params?.get('cuisine') || '');
  const [query, setQuery] = useState(params?.get('q') || '');
  const [openOnly, setOpenOnly] = useState(false);
  const [maxPrice, setMaxPrice] = useState('');
  const [minRating, setMinRating] = useState('');
  const [maxEta, setMaxEta] = useState('');
  const [vegOnly, setVegOnly] = useState(false);

  const [restaurants, setRestaurants] = useState<RestaurantSummary[]>([]);
  const [timePicks, setTimePicks] = useState<{ label: string; dishes: DishItem[] } | null>(null);
  const [recentOrders, setRecentOrders] = useState<OrderData[]>([]);
  const [loading, setLoading] = useState(true);

  const loadRestaurants = useCallback(async () => {
    setLoading(true);
    try {
      const qs = new URLSearchParams();
      if (city) qs.set('city', city);
      if (cuisine) qs.set('cuisine', cuisine);
      if (query) qs.set('q', query);
      if (openOnly) qs.set('open_only', 'true');
      if (maxPrice) qs.set('max_price', maxPrice);
      if (minRating) qs.set('min_rating', minRating);
      if (maxEta) qs.set('max_eta', maxEta);
      if (vegOnly) qs.set('diet', 'veg');
      qs.set('limit', '60');
      const res = await apiFetch<{ restaurants: RestaurantSummary[] }>(`/api/restaurants?${qs}`);
      setRestaurants(res.restaurants);
    } catch {
      showToast('Failed to load restaurants.', 'error');
    } finally {
      setLoading(false);
    }
  }, [city, cuisine, query, openOnly, maxPrice, minRating, maxEta, vegOnly, showToast]);

  useEffect(() => {
    void loadRestaurants();
  }, [loadRestaurants]);

  useEffect(() => {
    apiFetch<{ slot: { label: string }; dishes: DishItem[] }>(
      `/api/recommendations/time-of-day${city ? `?city=${encodeURIComponent(city)}` : ''}`,
    )
      .then((res) => setTimePicks({ label: res.slot.label, dishes: res.dishes }))
      .catch(() => setTimePicks(null));
  }, [city]);

  useEffect(() => {
    if (!user) return;
    apiFetch<{ orders: OrderData[] }>('/api/orders')
      .then((res) => setRecentOrders(res.orders.slice(0, 3)))
      .catch(() => setRecentOrders([]));
  }, [user]);

  const quickAdd = async (dishId: string) => {
    if (!user) {
      showToast('Please sign in to add items to cart.', 'info');
      return;
    }
    try {
      await apiFetch('/api/cart/add', {
        method: 'POST',
        body: JSON.stringify({ dish_id: dishId, quantity: 1 }),
      });
      await refreshCart();
      showToast('Added to cart!', 'success');
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Could not add dish.', 'error');
    }
  };

  return (
    <div className="mx-auto max-w-7xl px-4 py-8 sm:px-6 lg:px-8">
      {/* Header banner */}
      <div className="flex flex-col justify-between gap-4 rounded-3xl bg-gradient-to-r from-[#171717] via-[#26201b] to-[#FC8019]/90 p-6 text-white shadow-lg md:flex-row md:items-center md:p-8">
        <div>
          <p className="text-xs font-bold uppercase tracking-widest text-orange-300">
            {user ? `Welcome back, ${user.name}` : 'Twiggy Genie Food Discovery'}
          </p>
          <h1 className="mt-1 text-2xl font-black sm:text-3xl">
            {user
              ? `Safe ${user.diet} dining across ${city || user.city}`
              : 'Explore 120 Restaurants & 3,000 Dishes'}
          </h1>
          <p className="mt-1.5 text-sm text-white/80">
            {user?.allergens.length
              ? `Allergen guardrails active: automatically blocking ${user.allergens.join(', ')}.`
              : 'Use filters below or ask Genie AI for instant personalized picks.'}
          </p>
        </div>
        <Link
          href="/genie"
          className="inline-flex shrink-0 items-center justify-center gap-2 rounded-2xl bg-white px-5 py-3 text-sm font-bold text-[#171717] shadow-lg transition hover:bg-orange-50"
        >
          <Sparkles className="h-4 w-4 text-[#FC8019]" />
          Order with Genie AI
        </Link>
      </div>

      {/* Cuisine Chips */}
      <div className="mt-6 flex gap-2 overflow-x-auto pb-2">
        <button
          onClick={() => setCuisine('')}
          className={`shrink-0 rounded-full px-4 py-2 text-xs font-bold transition ${
            cuisine === ''
              ? 'bg-[#FC8019] text-white shadow-sm'
              : 'border border-orange-100 bg-white text-neutral-700 hover:border-orange-300'
          }`}
        >
          All Cuisines
        </button>
        {SUPPORTED_CUISINES.map((c) => (
          <button
            key={c}
            onClick={() => setCuisine(cuisine === c ? '' : c)}
            className={`shrink-0 rounded-full px-4 py-2 text-xs font-bold transition ${
              cuisine === c
                ? 'bg-[#FC8019] text-white shadow-sm'
                : 'border border-orange-100 bg-white text-neutral-700 hover:border-orange-300'
            }`}
          >
            {cuisineEmoji(c)} {c}
          </button>
        ))}
      </div>

      {/* Filter Bar */}
      <div className="mt-4 grid gap-3 rounded-2xl border border-orange-100 bg-white p-4 shadow-sm sm:grid-cols-2 lg:grid-cols-6">
        <div className="relative lg:col-span-2">
          <Search className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-neutral-400" />
          <input
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Search restaurant or dish..."
            className="w-full rounded-xl border border-neutral-200 py-2 pl-9 pr-3 text-sm outline-none focus:border-[#FC8019]"
          />
        </div>
        <select
          value={city}
          onChange={(e) => setCity(e.target.value)}
          className="rounded-xl border border-neutral-200 px-3 py-2 text-sm font-medium outline-none focus:border-[#FC8019]"
        >
          <option value="">All Cities</option>
          {SUPPORTED_CITIES.map((c) => (
            <option key={c} value={c}>
              {c}
            </option>
          ))}
        </select>
        <input
          type="number"
          value={maxPrice}
          onChange={(e) => setMaxPrice(e.target.value)}
          placeholder="Max price (₹)"
          className="rounded-xl border border-neutral-200 px-3 py-2 text-sm outline-none focus:border-[#FC8019]"
        />
        <input
          type="number"
          step="0.1"
          min="0"
          max="5"
          value={minRating}
          onChange={(e) => setMinRating(e.target.value)}
          placeholder="Min rating (e.g. 4.2)"
          className="rounded-xl border border-neutral-200 px-3 py-2 text-sm outline-none focus:border-[#FC8019]"
        />
        <input
          type="number"
          value={maxEta}
          onChange={(e) => setMaxEta(e.target.value)}
          placeholder="Max ETA (mins)"
          className="rounded-xl border border-neutral-200 px-3 py-2 text-sm outline-none focus:border-[#FC8019]"
        />

        <div className="flex flex-wrap items-center gap-3 sm:col-span-2 lg:col-span-6">
          <span className="flex items-center gap-1 text-xs font-bold uppercase text-neutral-400">
            <SlidersHorizontal className="h-3.5 w-3.5" /> Quick filters:
          </span>
          <label className="flex cursor-pointer items-center gap-1.5 text-xs font-semibold text-neutral-700">
            <input
              type="checkbox"
              checked={openOnly}
              onChange={(e) => setOpenOnly(e.target.checked)}
              className="accent-[#FC8019]"
            />
            Open now only
          </label>
          <label className="flex cursor-pointer items-center gap-1.5 text-xs font-semibold text-emerald-700">
            <input
              type="checkbox"
              checked={vegOnly}
              onChange={(e) => setVegOnly(e.target.checked)}
              className="accent-emerald-600"
            />
            Pure Veg dishes available
          </label>
          <button
            onClick={() => {
              setCity('');
              setCuisine('');
              setQuery('');
              setOpenOnly(false);
              setMaxPrice('');
              setMinRating('');
              setMaxEta('');
              setVegOnly(false);
            }}
            className="ml-auto text-xs font-bold text-[#FC8019] hover:underline"
          >
            Reset filters
          </button>
        </div>
      </div>

      {/* Time-of-day Recommendations */}
      {timePicks && timePicks.dishes.length > 0 && (
        <section className="mt-8">
          <h2 className="flex items-center gap-2 text-lg font-extrabold text-[#171717]">
            <Clock className="h-5 w-5 text-[#FC8019]" />
            {timePicks.label}
          </h2>
          <div className="mt-3 flex gap-4 overflow-x-auto pb-2">
            {timePicks.dishes.map((dish) => (
              <div
                key={dish.id}
                className="flex w-64 shrink-0 flex-col rounded-2xl border border-orange-100 bg-white p-4 shadow-sm"
              >
                <div className="flex items-center justify-between">
                  <DietBadge vegType={dish.veg_type} jainFriendly={dish.jain_friendly} />
                  <SpiceMeter level={dish.spice_level} />
                </div>
                <h3 className="mt-2 truncate text-sm font-bold text-[#171717]">{dish.name}</h3>
                <p className="truncate text-xs text-neutral-500">{dish.restaurant_name}</p>
                <div className="mt-auto flex items-center justify-between pt-3">
                  <span className="text-sm font-black text-[#171717]">₹{dish.price}</span>
                  <button
                    onClick={() => void quickAdd(dish.id)}
                    className="rounded-lg bg-orange-50 px-3 py-1.5 text-xs font-bold text-[#FC8019] transition hover:bg-[#FC8019] hover:text-white"
                  >
                    + Add
                  </button>
                </div>
              </div>
            ))}
          </div>
        </section>
      )}

      {/* Recent Orders strip */}
      {recentOrders.length > 0 && (
        <section className="mt-8">
          <div className="flex items-center justify-between">
            <h2 className="text-lg font-extrabold text-[#171717]">Recent Orders</h2>
            <Link href="/orders" className="text-xs font-bold text-[#FC8019] hover:underline">
              Track all →
            </Link>
          </div>
          <div className="mt-3 grid gap-3 sm:grid-cols-3">
            {recentOrders.map((o) => (
              <Link
                key={o.order_id}
                href="/orders"
                className="rounded-2xl border border-orange-100 bg-white p-4 shadow-sm transition hover:border-[#FC8019]"
              >
                <div className="flex items-center justify-between text-xs font-bold">
                  <span className="text-[#FC8019]">{o.restaurant.name}</span>
                  <span className="rounded-full bg-orange-50 px-2 py-0.5 text-[10px] text-[#171717]">
                    {o.status}
                  </span>
                </div>
                <p className="mt-1 truncate text-xs text-neutral-500">
                  {o.items.map((i) => `${i.quantity}× ${i.dish_name}`).join(', ')}
                </p>
                <p className="mt-2 text-sm font-extrabold text-[#171717]">₹{o.total_amount}</p>
              </Link>
            ))}
          </div>
        </section>
      )}

      {/* Restaurant Grid */}
      <section className="mt-10">
        <div className="mb-4 flex items-center justify-between">
          <h2 className="text-xl font-extrabold text-[#171717]">
            {loading ? 'Loading restaurants…' : `${restaurants.length} Restaurants Found`}
          </h2>
        </div>

        {loading ? (
          <div className="grid gap-5 sm:grid-cols-2 lg:grid-cols-3">
            {Array.from({ length: 6 }).map((_, i) => (
              <div
                key={i}
                className="h-64 animate-pulse rounded-2xl border border-orange-100 bg-white"
              />
            ))}
          </div>
        ) : restaurants.length === 0 ? (
          <div className="rounded-2xl border border-orange-100 bg-white p-12 text-center">
            <p className="text-base font-bold text-[#171717]">No matching restaurants found.</p>
            <p className="mt-1 text-sm text-neutral-500">
              Try relaxing your price, rating, or ETA filter.
            </p>
          </div>
        ) : (
          <div className="grid gap-5 sm:grid-cols-2 lg:grid-cols-3">
            {restaurants.map((r) => (
              <RestaurantCard key={r.id} restaurant={r} />
            ))}
          </div>
        )}
      </section>
    </div>
  );
}

export default function DashboardPage() {
  return (
    <Suspense fallback={<div className="p-12 text-center text-sm text-neutral-500">Loading…</div>}>
      <DashboardContent />
    </Suspense>
  );
}
