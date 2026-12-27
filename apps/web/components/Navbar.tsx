'use client';

import React, { useState } from 'react';
import Link from 'next/link';
import { usePathname, useRouter } from 'next/navigation';
import {
  LayoutDashboard,
  LogOut,
  Menu,
  Package,
  Shield,
  ShoppingBag,
  Sparkles,
  User,
  UtensilsCrossed,
  X,
} from 'lucide-react';
import { useApp } from './AppProvider';

export function Navbar() {
  const { user, cart, logout } = useApp();
  const pathname = usePathname();
  const router = useRouter();
  const [mobileOpen, setMobileOpen] = useState(false);

  const links = [
    { href: '/dashboard', label: 'Explore', icon: LayoutDashboard },
    { href: '/genie', label: 'Genie AI', icon: Sparkles, highlight: true },
    { href: '/orders', label: 'Orders', icon: Package },
    { href: '/profile', label: 'Profile', icon: User },
  ];
  if (user?.role === 'ADMIN') {
    links.push({ href: '/admin', label: 'Admin', icon: Shield });
  }

  return (
    <header className="sticky top-0 z-40 border-b border-orange-100/80 bg-white/90 backdrop-blur-md">
      <div className="mx-auto flex h-16 max-w-7xl items-center justify-between px-4 sm:px-6 lg:px-8">
        <Link href="/" className="flex items-center gap-2.5 group">
          <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-gradient-to-br from-[#FC8019] to-[#ff9f4a] text-white shadow-sm shadow-orange-200 transition-transform group-hover:scale-105">
            <UtensilsCrossed className="h-5 w-5" />
          </div>
          <div className="leading-tight">
            <span className="text-lg font-extrabold tracking-tight text-[#171717]">
              Twiggy <span className="text-[#FC8019]">Genie</span>
            </span>
            <span className="hidden block text-[10px] font-semibold uppercase tracking-widest text-neutral-400 sm:block">
              MCP Food Ordering
            </span>
          </div>
        </Link>

        <nav className="hidden items-center gap-1 md:flex">
          {links.map((item) => {
            const Icon = item.icon;
            const active = pathname === item.href || pathname?.startsWith(`${item.href}/`);
            return (
              <Link
                key={item.href}
                href={item.href}
                className={`flex items-center gap-1.5 rounded-xl px-3.5 py-2 text-sm font-semibold transition-all ${
                  active
                    ? item.highlight
                      ? 'bg-[#FC8019] text-white shadow-sm shadow-orange-200'
                      : 'bg-orange-50 text-[#FC8019]'
                    : item.highlight
                      ? 'bg-orange-50/90 text-[#FC8019] hover:bg-[#FC8019] hover:text-white'
                      : 'text-neutral-600 hover:bg-neutral-100 hover:text-[#171717]'
                }`}
              >
                <Icon className="h-4 w-4" />
                {item.label}
              </Link>
            );
          })}
        </nav>

        <div className="flex items-center gap-2.5">
          <Link
            href="/cart"
            className="relative flex items-center gap-1.5 rounded-xl border border-orange-100 bg-[#FFF9F2] px-3 py-2 text-sm font-semibold text-[#171717] transition hover:border-[#FC8019] hover:bg-orange-50"
          >
            <ShoppingBag className="h-4 w-4 text-[#FC8019]" />
            <span className="hidden sm:inline">Cart</span>
            {cart && cart.item_count > 0 && (
              <span className="flex h-5 min-w-5 items-center justify-center rounded-full bg-[#FC8019] px-1.5 text-xs font-bold text-white">
                {cart.item_count}
              </span>
            )}
          </Link>

          {user ? (
            <div className="hidden items-center gap-2 md:flex">
              <div className="flex items-center gap-1.5 rounded-full bg-neutral-100 px-3 py-1 text-xs font-semibold text-neutral-700">
                <span className="h-2 w-2 rounded-full bg-emerald-500" />
                <span className="capitalize">{user.diet}</span>
                {user.allergens.length > 0 && (
                  <span className="text-red-600">· No {user.allergens.join('/')}</span>
                )}
              </div>
              <button
                onClick={() => {
                  logout();
                  router.push('/');
                }}
                title="Logout"
                className="flex h-9 w-9 items-center justify-center rounded-xl text-neutral-500 transition hover:bg-red-50 hover:text-red-600"
              >
                <LogOut className="h-4 w-4" />
              </button>
            </div>
          ) : (
            <Link
              href="/auth"
              className="rounded-xl bg-[#171717] px-4 py-2 text-sm font-semibold text-white transition hover:bg-[#FC8019]"
            >
              Sign in
            </Link>
          )}

          <button
            onClick={() => setMobileOpen((v) => !v)}
            className="flex h-9 w-9 items-center justify-center rounded-xl border border-neutral-200 md:hidden"
            aria-label="Toggle menu"
          >
            {mobileOpen ? <X className="h-5 w-5" /> : <Menu className="h-5 w-5" />}
          </button>
        </div>
      </div>

      {mobileOpen && (
        <div className="border-t border-orange-100 bg-white px-4 py-3 md:hidden">
          <div className="flex flex-col gap-1">
            {links.map((item) => {
              const Icon = item.icon;
              return (
                <Link
                  key={item.href}
                  href={item.href}
                  onClick={() => setMobileOpen(false)}
                  className="flex items-center gap-2 rounded-xl px-3 py-2.5 text-sm font-semibold text-neutral-700 hover:bg-orange-50 hover:text-[#FC8019]"
                >
                  <Icon className="h-4 w-4" />
                  {item.label}
                </Link>
              );
            })}
            {user && (
              <button
                onClick={() => {
                  setMobileOpen(false);
                  logout();
                  router.push('/');
                }}
                className="flex items-center gap-2 rounded-xl px-3 py-2.5 text-left text-sm font-semibold text-red-600 hover:bg-red-50"
              >
                <LogOut className="h-4 w-4" />
                Sign out ({user.name})
              </button>
            )}
          </div>
        </div>
      )}
    </header>
  );
}
