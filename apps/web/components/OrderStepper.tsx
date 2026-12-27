'use client';

import React from 'react';
import { CheckCircle2, ChefHat, Clock, PackageCheck, Truck, XCircle } from 'lucide-react';

const STEPS = [
  { key: 'PLACED', label: 'Placed', icon: Clock },
  { key: 'ACCEPTED', label: 'Accepted', icon: CheckCircle2 },
  { key: 'PREPARING', label: 'Preparing', icon: ChefHat },
  { key: 'OUT_FOR_DELIVERY', label: 'On the Way', icon: Truck },
  { key: 'DELIVERED', label: 'Delivered', icon: PackageCheck },
];

export function OrderStepper({ status }: { status: string }) {
  if (status === 'CANCELLED') {
    return (
      <div className="flex items-center gap-2 rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm font-semibold text-red-700">
        <XCircle className="h-5 w-5" />
        This order has been cancelled.
      </div>
    );
  }

  const currentIdx = STEPS.findIndex((s) => s.key === status);

  return (
    <div className="relative flex items-center justify-between pt-2">
      <div className="absolute left-5 right-5 top-6 h-1 rounded-full bg-orange-100" />
      <div
        className="absolute left-5 top-6 h-1 rounded-full bg-[#FC8019] transition-all duration-700"
        style={{
          width: `calc(${Math.max(0, currentIdx) / (STEPS.length - 1)} * (100% - 2.5rem))`,
        }}
      />
      {STEPS.map((step, idx) => {
        const Icon = step.icon;
        const done = idx <= currentIdx;
        const active = idx === currentIdx && status !== 'DELIVERED';
        return (
          <div key={step.key} className="relative z-10 flex flex-col items-center gap-1.5">
            <div
              className={`flex h-9 w-9 items-center justify-center rounded-full border-2 transition-all ${
                done
                  ? 'border-[#FC8019] bg-[#FC8019] text-white shadow-md shadow-orange-200'
                  : 'border-orange-200 bg-white text-neutral-400'
              } ${active ? 'ring-4 ring-orange-200/70' : ''}`}
            >
              <Icon className="h-4 w-4" />
            </div>
            <span
              className={`text-[11px] font-semibold sm:text-xs ${
                done ? 'text-[#171717]' : 'text-neutral-400'
              }`}
            >
              {step.label}
            </span>
          </div>
        );
      })}
    </div>
  );
}
