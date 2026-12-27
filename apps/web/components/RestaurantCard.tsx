'use client';

import React from 'react';
import Link from 'next/link';
import { Clock, MapPin, Star } from 'lucide-react';
import type { RestaurantSummary } from '@/lib/api';
import { cuisineEmoji, cuisineGradient } from './FoodBadges';

export function RestaurantCard({ restaurant }: { restaurant: RestaurantSummary }) {
  const closed = !restaurant.accepting_orders;
  return (
    <Link
      href={`/restaurants/${restaurant.id}`}
      className="group flex flex-col overflow-hidden rounded-2xl border border-orange-100/80 bg-white shadow-sm transition-all duration-200 hover:-translate-y-0.5 hover:border-orange-200 hover:shadow-lg"
    >
      <div
        className={`relative flex h-36 items-center justify-center bg-gradient-to-br ${cuisineGradient(
          restaurant.cuisine,
        )} ${closed ? 'grayscale' : ''}`}
      >
        <span className="text-6xl drop-shadow-md transition-transform duration-300 group-hover:scale-110">
          {cuisineEmoji(restaurant.cuisine)}
        </span>
        <div className="absolute left-3 top-3 flex items-center gap-1.5">
          <span className="rounded-lg bg-black/55 px-2 py-0.5 text-[11px] font-bold text-white backdrop-blur-sm">
            {restaurant.id}
          </span>
          {closed ? (
            <span className="rounded-lg bg-red-600 px-2 py-0.5 text-[11px] font-bold text-white shadow">
              CLOSED
            </span>
          ) : (
            <span className="rounded-lg bg-emerald-600/95 px-2 py-0.5 text-[11px] font-bold text-white shadow">
              OPEN
            </span>
          )}
        </div>
        <div className="absolute bottom-3 right-3 flex items-center gap-1 rounded-lg bg-white/95 px-2 py-0.5 text-xs font-bold text-[#171717] shadow">
          <Clock className="h-3 w-3 text-[#FC8019]" />
          {restaurant.eta_minutes} min
        </div>
      </div>

      <div className="flex flex-1 flex-col p-4">
        <div className="flex items-start justify-between gap-2">
          <h3 className="truncate text-base font-bold text-[#171717] group-hover:text-[#FC8019]">
            {restaurant.name}
          </h3>
          <span className="flex shrink-0 items-center gap-1 rounded-lg bg-emerald-600 px-1.5 py-0.5 text-xs font-bold text-white">
            <Star className="h-3 w-3 fill-white" />
            {restaurant.rating.toFixed(1)}
          </span>
        </div>

        <p className="mt-1 text-xs font-semibold text-neutral-500">
          {restaurant.cuisine} · {'₹'.repeat(Math.max(1, restaurant.price_band))}
        </p>

        <p className="mt-2 line-clamp-2 text-xs text-neutral-500">{restaurant.description}</p>

        <div className="mt-auto flex items-center justify-between border-t border-orange-50 pt-3 text-xs text-neutral-500">
          <span className="flex items-center gap-1">
            <MapPin className="h-3 w-3 text-[#FC8019]" />
            {restaurant.city} · {restaurant.distance_km.toFixed(1)} km
          </span>
          {restaurant.min_price ? (
            <span className="font-semibold text-[#171717]">From ₹{restaurant.min_price}</span>
          ) : (
            <span>{restaurant.open_hours}</span>
          )}
        </div>
      </div>
    </Link>
  );
}
