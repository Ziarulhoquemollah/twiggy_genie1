'use client';

import React, { useEffect, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import {
  ArrowRight,
  Bot,
  CheckCircle2,
  Cpu,
  Lock,
  Search,
  ShieldCheck,
  Sparkles,
  Terminal,
  Truck,
} from 'lucide-react';
import { apiFetch, getMcpUrl, MCP_URL, SUPPORTED_CITIES, type RestaurantSummary } from '@/lib/api';
import { RestaurantCard } from '@/components/RestaurantCard';

export default function LandingPage() {
  const router = useRouter();
  const [query, setQuery] = useState('');
  const [city, setCity] = useState('Bengaluru');
  const [featured, setFeatured] = useState<RestaurantSummary[]>([]);
  const [mcpUrl, setMcpUrl] = useState(MCP_URL);

  useEffect(() => {
    setMcpUrl(getMcpUrl());
  }, []);

  useEffect(() => {
    apiFetch<{ restaurants: RestaurantSummary[] }>(
      `/api/restaurants?city=${encodeURIComponent(city)}&open_only=true&limit=6`,
    )
      .then((res) => setFeatured(res.restaurants))
      .catch(() => setFeatured([]));
  }, [city]);

  const handleSearch = (e: React.FormEvent) => {
    e.preventDefault();
    router.push(`/dashboard?city=${encodeURIComponent(city)}&q=${encodeURIComponent(query)}`);
  };

  return (
    <div className="pb-20">
      {/* Hero */}
      <section className="relative overflow-hidden border-b border-orange-100 bg-gradient-to-b from-[#FFF3E3] via-[#FFF9F2] to-[#FFF9F2]">
        <div className="pointer-events-none absolute -right-24 -top-24 h-96 w-96 rounded-full bg-[#FC8019]/15 blur-3xl" />
        <div className="pointer-events-none absolute -left-24 top-20 h-80 w-80 rounded-full bg-amber-300/20 blur-3xl" />

        <div className="relative mx-auto max-w-7xl px-4 pb-16 pt-14 sm:px-6 lg:px-8 lg:pb-20 lg:pt-20">
          <div className="mx-auto max-w-3xl text-center">
            <span className="inline-flex items-center gap-2 rounded-full border border-orange-200 bg-white px-4 py-1.5 text-xs font-bold text-[#FC8019] shadow-sm">
              <Sparkles className="h-3.5 w-3.5" />
              Powered by Model Context Protocol (MCP) · Streamable HTTP
            </span>

            <h1 className="mt-6 text-4xl font-black tracking-tight text-[#171717] sm:text-6xl">
              Order food with <span className="text-[#FC8019]">any AI</span> — safely &amp; verified.
            </h1>

            <p className="mt-5 text-base text-neutral-600 sm:text-lg">
              Connect Claude, ChatGPT, Gemini, Cursor, or <strong>Twiggy Genie AI</strong> to 120 real restaurants and 3,000 dishes across 6 Indian cities — with backend-enforced diet, allergen, budget, and confirmation-ID guardrails.
            </p>

            {/* Search bar */}
            <form
              onSubmit={handleSearch}
              className="mx-auto mt-8 flex max-w-2xl flex-col gap-2 rounded-2xl border border-orange-200 bg-white p-2 shadow-xl shadow-orange-100/80 sm:flex-row sm:items-center"
            >
              <select
                value={city}
                onChange={(e) => setCity(e.target.value)}
                className="rounded-xl bg-[#FFF9F2] px-3 py-3 text-sm font-semibold text-[#171717] outline-none sm:w-40"
                aria-label="Select city"
              >
                {SUPPORTED_CITIES.map((c) => (
                  <option key={c} value={c}>
                    {c}
                  </option>
                ))}
              </select>
              <div className="relative flex-1">
                <Search className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-neutral-400" />
                <input
                  value={query}
                  onChange={(e) => setQuery(e.target.value)}
                  placeholder="Search biryani, masala dosa, jain food..."
                  className="w-full rounded-xl py-3 pl-9 pr-3 text-sm text-[#171717] outline-none placeholder:text-neutral-400"
                />
              </div>
              <button
                type="submit"
                className="flex items-center justify-center gap-1.5 rounded-xl bg-[#FC8019] px-5 py-3 text-sm font-bold text-white transition hover:bg-[#e06b0a]"
              >
                Explore
                <ArrowRight className="h-4 w-4" />
              </button>
            </form>

            <div className="mt-6 flex flex-wrap items-center justify-center gap-3">
              <Link
                href="/genie"
                className="inline-flex items-center gap-2 rounded-xl bg-[#171717] px-6 py-3 text-sm font-bold text-white shadow-lg transition hover:bg-[#FC8019]"
              >
                <Sparkles className="h-4 w-4" />
                Chat with Genie AI
              </Link>
              <Link
                href="/auth"
                className="inline-flex items-center gap-2 rounded-xl border border-neutral-300 bg-white px-6 py-3 text-sm font-bold text-[#171717] transition hover:border-[#FC8019] hover:text-[#FC8019]"
              >
                Create Free Account
              </Link>
            </div>
          </div>

          {/* Trust bar */}
          <div className="mx-auto mt-12 grid max-w-4xl grid-cols-2 gap-4 sm:grid-cols-4">
            {[
              { label: 'Restaurants', value: '120' },
              { label: 'Dishes', value: '3,000' },
              { label: 'MCP Tools', value: '8' },
              { label: 'Cities', value: '6' },
            ].map((s) => (
              <div
                key={s.label}
                className="rounded-2xl border border-orange-100 bg-white/80 p-4 text-center shadow-sm backdrop-blur"
              >
                <div className="text-2xl font-black text-[#FC8019]">{s.value}</div>
                <div className="text-xs font-semibold uppercase tracking-wide text-neutral-500">
                  {s.label}
                </div>
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* How it works */}
      <section className="mx-auto max-w-7xl px-4 py-16 sm:px-6 lg:px-8">
        <div className="text-center">
          <h2 className="text-3xl font-extrabold tracking-tight text-[#171717]">
            How Twiggy Genie Works
          </h2>
          <p className="mt-2 text-sm text-neutral-600">
            Zero blind LLM orders — every single safety check executes in PostgreSQL-backed backend code.
          </p>
        </div>

        <div className="mt-10 grid gap-6 md:grid-cols-4">
          {[
            {
              icon: Bot,
              title: '1. Ask Naturally',
              desc: 'Say "Spicy veg under ₹300 in 30 mins, no peanuts" in English or Hinglish.',
            },
            {
              icon: Cpu,
              title: '2. MCP Tool Calls',
              desc: 'Genie calls the real /mcp Streamable HTTP server with your bearer token.',
            },
            {
              icon: ShieldCheck,
              title: '3. Guardrails Enforced',
              desc: 'Diet, allergens, closed restaurants, prompt injections & ₹2,000 threshold enforced server-side.',
            },
            {
              icon: Lock,
              title: '4. Verified Checkout',
              desc: 'preview_order issues a cryptographic confirmation_id required by place_order.',
            },
          ].map((step) => {
            const Icon = step.icon;
            return (
              <div
                key={step.title}
                className="rounded-2xl border border-orange-100 bg-white p-6 shadow-sm"
              >
                <div className="flex h-11 w-11 items-center justify-center rounded-xl bg-orange-50 text-[#FC8019]">
                  <Icon className="h-5 w-5" />
                </div>
                <h3 className="mt-4 text-base font-bold text-[#171717]">{step.title}</h3>
                <p className="mt-2 text-sm leading-relaxed text-neutral-600">{step.desc}</p>
              </div>
            );
          })}
        </div>
      </section>

      {/* Live Featured Restaurants */}
      <section className="mx-auto max-w-7xl px-4 py-8 sm:px-6 lg:px-8">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div>
            <h2 className="text-2xl font-extrabold text-[#171717]">
              Top Open Restaurants in {city}
            </h2>
            <p className="text-sm text-neutral-500">Live from PostgreSQL with Haversine delivery ETA</p>
          </div>
          <Link
            href={`/dashboard?city=${encodeURIComponent(city)}`}
            className="inline-flex items-center gap-1 text-sm font-bold text-[#FC8019] hover:underline"
          >
            View all restaurants <ArrowRight className="h-4 w-4" />
          </Link>
        </div>

        <div className="mt-6 grid gap-5 sm:grid-cols-2 lg:grid-cols-3">
          {featured.length > 0
            ? featured.map((r) => <RestaurantCard key={r.id} restaurant={r} />)
            : Array.from({ length: 3 }).map((_, idx) => (
                <div
                  key={idx}
                  className="h-64 animate-pulse rounded-2xl border border-orange-100 bg-white"
                />
              ))}
        </div>
      </section>

      {/* MCP Integration snippet */}
      <section className="mx-auto mt-14 max-w-7xl px-4 sm:px-6 lg:px-8">
        <div className="grid items-center gap-8 overflow-hidden rounded-3xl bg-[#171717] p-8 text-white shadow-2xl md:grid-cols-2 md:p-12">
          <div>
            <span className="inline-flex items-center gap-1.5 rounded-full bg-white/10 px-3 py-1 text-xs font-semibold text-[#FC8019]">
              <Terminal className="h-3.5 w-3.5" />
              Bring Your Own AI Assistant
            </span>
            <h2 className="mt-4 text-3xl font-extrabold">
              Works with Claude, Cursor, ChatGPT &amp; MCP Inspector
            </h2>
            <p className="mt-3 text-sm leading-relaxed text-neutral-300">
              Generate a per-user bearer token in your Profile page and connect any MCP-compatible client to <code className="rounded bg-white/10 px-1.5 py-0.5 text-orange-300">POST /mcp</code> using Streamable HTTP transport.
            </p>
            <ul className="mt-5 space-y-2 text-sm text-neutral-200">
              {[
                'search_restaurants · get_menu · add_to_cart · view_cart',
                'preview_order · place_order · track_order · cancel_order',
                'Live SSE order tracking simulator',
              ].map((line) => (
                <li key={line} className="flex items-center gap-2">
                  <CheckCircle2 className="h-4 w-4 text-emerald-400" />
                  <span>{line}</span>
                </li>
              ))}
            </ul>
            <Link
              href="/profile"
              className="mt-6 inline-flex items-center gap-2 rounded-xl bg-[#FC8019] px-5 py-2.5 text-sm font-bold text-white transition hover:bg-[#e06b0a]"
            >
              Get Your MCP Token <Truck className="h-4 w-4" />
            </Link>
          </div>
          <pre className="overflow-x-auto rounded-2xl border border-white/10 bg-black/50 p-5 text-xs leading-relaxed text-emerald-300">
{`{
  "mcpServers": {
    "twiggy-genie": {
      "url": "${mcpUrl}",
      "transport": "streamable-http",
      "headers": {
        "Authorization": "Bearer YOUR_USER_TOKEN"
      }
    }
  }
}`}
          </pre>
        </div>
      </section>
    </div>
  );
}
