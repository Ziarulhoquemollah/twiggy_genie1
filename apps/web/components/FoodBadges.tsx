'use client';

import React from 'react';
import { Flame, Leaf } from 'lucide-react';

export function DietBadge({ vegType, jainFriendly }: { vegType: string; jainFriendly?: boolean }) {
  const color =
    vegType === 'veg'
      ? 'border-emerald-600 text-emerald-600'
      : vegType === 'egg'
        ? 'border-amber-600 text-amber-600'
        : 'border-red-600 text-red-600';
  const dot =
    vegType === 'veg'
      ? 'bg-emerald-600'
      : vegType === 'egg'
        ? 'bg-amber-600'
        : 'bg-red-600';
  const label = vegType === 'veg' ? 'Veg' : vegType === 'egg' ? 'Egg' : 'Non-Veg';

  return (
    <span className="inline-flex items-center gap-1.5">
      <span
        className={`inline-flex h-4 w-4 items-center justify-center rounded-[4px] border-2 ${color}`}
        title={label}
      >
        <span className={`h-2 w-2 rounded-full ${dot}`} />
      </span>
      {jainFriendly && (
        <span className="inline-flex items-center gap-0.5 rounded-full bg-emerald-50 px-2 py-0.5 text-[10px] font-bold text-emerald-700 ring-1 ring-emerald-200">
          <Leaf className="h-2.5 w-2.5" />
          JAIN
        </span>
      )}
    </span>
  );
}

export function SpiceMeter({ level }: { level: number }) {
  if (level <= 0) {
    return <span className="text-[11px] font-medium text-neutral-400">Mild</span>;
  }
  return (
    <span className="inline-flex items-center gap-0.5" title={`Spice level ${level}/5`}>
      {Array.from({ length: 5 }).map((_, i) => (
        <Flame
          key={i}
          className={`h-3 w-3 ${i < level ? 'fill-[#FC8019] text-[#FC8019]' : 'text-neutral-200'}`}
        />
      ))}
    </span>
  );
}

const CUISINE_EMOJI: Record<string, string> = {
  'South Indian': '🥞',
  'North Indian': '🍛',
  Biryani: '🍲',
  Chinese: '🍜',
  'Street Food': '🥟',
  Healthy: '🥗',
  Desserts: '🍨',
  Seafood: '🦐',
};

export function cuisineEmoji(cuisine: string): string {
  return CUISINE_EMOJI[cuisine] ?? '🍽️';
}

export function cuisineGradient(cuisine: string): string {
  const map: Record<string, string> = {
    'South Indian': 'from-amber-400/90 to-orange-500/90',
    'North Indian': 'from-orange-500/90 to-red-500/90',
    Biryani: 'from-amber-500/90 to-amber-700/90',
    Chinese: 'from-rose-500/90 to-orange-500/90',
    'Street Food': 'from-yellow-400/90 to-orange-500/90',
    Healthy: 'from-emerald-400/90 to-teal-600/90',
    Desserts: 'from-pink-400/90 to-rose-500/90',
    Seafood: 'from-sky-400/90 to-blue-600/90',
  };
  return map[cuisine] ?? 'from-orange-400 to-orange-600';
}
