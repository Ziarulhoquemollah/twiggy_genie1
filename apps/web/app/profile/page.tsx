'use client';

import React, { useEffect, useState } from 'react';
import Link from 'next/link';
import { Copy, KeyRound, MapPin, Plus, ShieldCheck, Trash2, User } from 'lucide-react';
import {
  ALLERGEN_OPTIONS,
  apiFetch,
  getMcpUrl,
  MCP_URL,
  SUPPORTED_CITIES,
  type UserProfile,
} from '@/lib/api';
import { useApp } from '@/components/AppProvider';

interface SavedAddress {
  id: string;
  label: string;
  addressLine: string;
  city: string;
  latitude: number;
  longitude: number;
  isDefault: boolean;
}

interface McpTokenMeta {
  id: string;
  name: string;
  prefix: string;
  createdAt: string;
  lastUsedAt: string | null;
}

export default function ProfilePage() {
  const { user, refreshUser, showToast } = useApp();
  const [name, setName] = useState('');
  const [city, setCity] = useState('Delhi');
  const [address, setAddress] = useState('');
  const [diet, setDiet] = useState<'veg' | 'nonveg' | 'eggetarian' | 'jain'>('veg');
  const [allergens, setAllergens] = useState<string[]>([]);
  const [budget, setBudget] = useState(500);
  const [saving, setSaving] = useState(false);

  const [addresses, setAddresses] = useState<SavedAddress[]>([]);
  const [newLabel, setNewLabel] = useState('Work');
  const [newAddrLine, setNewAddrLine] = useState('');
  const [newAddrCity, setNewAddrCity] = useState('Bengaluru');

  const [tokens, setTokens] = useState<McpTokenMeta[]>([]);
  const [tokenName, setTokenName] = useState('Claude Desktop');
  const [freshToken, setFreshToken] = useState<string | null>(null);
  const [mcpUrl, setMcpUrl] = useState(MCP_URL);

  useEffect(() => {
    setMcpUrl(getMcpUrl());
  }, []);

  useEffect(() => {
    if (!user) return;
    setName(user.name);
    setCity(user.city);
    setAddress(user.address);
    setDiet(user.diet);
    setAllergens(user.allergens);
    setBudget(user.budget);

    apiFetch<{ addresses: SavedAddress[] }>('/api/auth/addresses')
      .then((res) => setAddresses(res.addresses))
      .catch(() => undefined);
    apiFetch<{ tokens: McpTokenMeta[] }>('/api/auth/mcp-tokens')
      .then((res) => setTokens(res.tokens))
      .catch(() => undefined);
  }, [user]);

  if (!user) {
    return (
      <div className="mx-auto max-w-xl px-4 py-16 text-center">
        <div className="rounded-3xl border border-orange-100 bg-white p-10">
          <User className="mx-auto h-10 w-10 text-[#FC8019]" />
          <h1 className="mt-4 text-xl font-black">Sign in to manage your profile</h1>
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

  const saveProfile = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    try {
      await apiFetch<{ user: UserProfile }>('/api/auth/profile', {
        method: 'PUT',
        body: JSON.stringify({ name, city, address, diet, allergens, budget }),
      });
      await refreshUser();
      showToast('Safety profile updated!', 'success');
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Update failed.', 'error');
    } finally {
      setSaving(false);
    }
  };

  const addAddress = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newAddrLine.trim()) return;
    try {
      const res = await apiFetch<{ address: SavedAddress }>('/api/auth/addresses', {
        method: 'POST',
        body: JSON.stringify({ label: newLabel, addressLine: newAddrLine, city: newAddrCity, isDefault: true }),
      });
      setAddresses((prev) => [res.address, ...prev.map((a) => ({ ...a, isDefault: false }))]);
      setNewAddrLine('');
      await refreshUser();
      showToast('Address added & set as default.', 'success');
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Failed to add address.', 'error');
    }
  };

  const createMcpToken = async () => {
    try {
      const res = await apiFetch<{ token: string; meta: McpTokenMeta }>('/api/auth/mcp-tokens', {
        method: 'POST',
        body: JSON.stringify({ name: tokenName }),
      });
      setFreshToken(res.token);
      setTokens((prev) => [res.meta, ...prev]);
      showToast('MCP Bearer token generated! Copy it now.', 'success');
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Failed to generate token.', 'error');
    }
  };

  const revokeToken = async (id: string) => {
    try {
      await apiFetch(`/api/auth/mcp-tokens/${id}`, { method: 'DELETE' });
      setTokens((prev) => prev.filter((t) => t.id !== id));
      showToast('Token revoked.', 'info');
    } catch {
      // ignore
    }
  };

  const copyText = (text: string) => {
    navigator.clipboard.writeText(text);
    showToast('Copied to clipboard!', 'success');
  };

  return (
    <div className="mx-auto max-w-5xl space-y-8 px-4 py-8 sm:px-6">
      <div>
        <h1 className="text-3xl font-black text-[#171717]">Profile &amp; MCP Access</h1>
        <p className="text-sm text-neutral-500">
          Your diet, allergen, and budget rules are enforced server-side across REST &amp; MCP.
        </p>
      </div>

      {/* Safety Profile Form */}
      <form
        onSubmit={saveProfile}
        className="rounded-3xl border border-orange-100 bg-white p-6 shadow-sm sm:p-8"
      >
        <div className="flex items-center gap-2 text-lg font-extrabold text-[#171717]">
          <ShieldCheck className="h-5 w-5 text-emerald-600" />
          Dietary &amp; Allergen Preferences
        </div>

        <div className="mt-5 grid gap-4 sm:grid-cols-2">
          <div>
            <label className="mb-1 block text-xs font-bold uppercase text-neutral-500">Name</label>
            <input
              value={name}
              onChange={(e) => setName(e.target.value)}
              className="w-full rounded-xl border border-neutral-200 px-3.5 py-2.5 text-sm outline-none focus:border-[#FC8019]"
            />
          </div>
          <div>
            <label className="mb-1 block text-xs font-bold uppercase text-neutral-500">Email</label>
            <input
              disabled
              value={user.email}
              className="w-full rounded-xl border border-neutral-100 bg-neutral-50 px-3.5 py-2.5 text-sm text-neutral-500"
            />
          </div>
          <div>
            <label className="mb-1 block text-xs font-bold uppercase text-neutral-500">City</label>
            <select
              value={city}
              onChange={(e) => setCity(e.target.value)}
              className="w-full rounded-xl border border-neutral-200 px-3.5 py-2.5 text-sm outline-none focus:border-[#FC8019]"
            >
              {SUPPORTED_CITIES.map((c) => (
                <option key={c} value={c}>
                  {c}
                </option>
              ))}
            </select>
          </div>
          <div>
            <label className="mb-1 block text-xs font-bold uppercase text-neutral-500">
              Default Budget (₹)
            </label>
            <input
              type="number"
              min={50}
              max={50000}
              value={budget}
              onChange={(e) => setBudget(Number(e.target.value))}
              className="w-full rounded-xl border border-neutral-200 px-3.5 py-2.5 text-sm outline-none focus:border-[#FC8019]"
            />
          </div>
          <div className="sm:col-span-2">
            <label className="mb-1 block text-xs font-bold uppercase text-neutral-500">
              Default Delivery Address
            </label>
            <input
              value={address}
              onChange={(e) => setAddress(e.target.value)}
              className="w-full rounded-xl border border-neutral-200 px-3.5 py-2.5 text-sm outline-none focus:border-[#FC8019]"
            />
          </div>
        </div>

        <div className="mt-5">
          <label className="mb-2 block text-xs font-bold uppercase text-neutral-500">Diet</label>
          <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
            {(['veg', 'jain', 'eggetarian', 'nonveg'] as const).map((d) => (
              <button
                key={d}
                type="button"
                onClick={() => setDiet(d)}
                className={`rounded-xl border px-3 py-2.5 text-xs font-bold uppercase transition ${
                  diet === d
                    ? 'border-[#FC8019] bg-orange-50 text-[#FC8019]'
                    : 'border-neutral-200 text-neutral-600'
                }`}
              >
                {d === 'nonveg' ? 'Non-Veg' : d}
              </button>
            ))}
          </div>
        </div>

        <div className="mt-5">
          <label className="mb-2 block text-xs font-bold uppercase text-neutral-500">
            Allergens (Blocked Everywhere)
          </label>
          <div className="flex flex-wrap gap-2">
            {ALLERGEN_OPTIONS.map((a) => (
              <button
                key={a.id}
                type="button"
                onClick={() =>
                  setAllergens((prev) =>
                    prev.includes(a.id) ? prev.filter((x) => x !== a.id) : [...prev, a.id],
                  )
                }
                className={`rounded-full border px-3.5 py-1.5 text-xs font-semibold transition ${
                  allergens.includes(a.id)
                    ? 'border-red-400 bg-red-50 text-red-700'
                    : 'border-neutral-200 text-neutral-600'
                }`}
              >
                {allergens.includes(a.id) ? '✕ ' : ''}
                {a.label}
              </button>
            ))}
          </div>
        </div>

        <button
          type="submit"
          disabled={saving}
          className="mt-6 rounded-xl bg-[#FC8019] px-6 py-2.5 text-sm font-bold text-white shadow-sm hover:bg-[#e06b0a]"
        >
          {saving ? 'Saving…' : 'Save Safety Profile'}
        </button>
      </form>

      {/* MCP Bearer Tokens */}
      <section className="rounded-3xl border border-orange-100 bg-white p-6 shadow-sm sm:p-8">
        <div className="flex items-center gap-2 text-lg font-extrabold text-[#171717]">
          <KeyRound className="h-5 w-5 text-[#FC8019]" />
          Per-User MCP Bearer Tokens
        </div>
        <p className="mt-1 text-xs text-neutral-500">
          Connect Claude Desktop, Cursor, ChatGPT, or MCP Inspector directly to{' '}
          <code className="rounded bg-orange-50 px-1.5 py-0.5 font-mono text-[#FC8019]">
            {mcpUrl}
          </code>
        </p>

        <div className="mt-4 flex flex-col gap-2 sm:flex-row">
          <input
            value={tokenName}
            onChange={(e) => setTokenName(e.target.value)}
            placeholder="Token label (e.g. Cursor IDE)"
            className="flex-1 rounded-xl border border-neutral-200 px-3.5 py-2 text-sm outline-none focus:border-[#FC8019]"
          />
          <button
            onClick={() => void createMcpToken()}
            className="inline-flex items-center justify-center gap-1.5 rounded-xl bg-[#171717] px-5 py-2 text-sm font-bold text-white hover:bg-[#FC8019]"
          >
            <Plus className="h-4 w-4" /> Generate Token
          </button>
        </div>

        {freshToken && (
          <div className="mt-4 rounded-2xl border border-emerald-200 bg-emerald-50 p-4">
            <p className="text-xs font-bold text-emerald-800">
              Copy this token now — it won&apos;t be shown again!
            </p>
            <div className="mt-2 flex items-center gap-2">
              <code className="flex-1 overflow-x-auto rounded-lg bg-white px-3 py-2 font-mono text-xs text-[#171717]">
                {freshToken}
              </code>
              <button
                onClick={() => copyText(freshToken)}
                className="rounded-lg bg-emerald-600 p-2 text-white hover:bg-emerald-700"
              >
                <Copy className="h-4 w-4" />
              </button>
            </div>
            <pre className="mt-3 overflow-x-auto rounded-xl bg-[#171717] p-3 text-[11px] text-emerald-300">
{JSON.stringify(
  {
    mcpServers: {
      'twiggy-genie': {
        url: mcpUrl,
        transport: 'streamable-http',
        headers: { Authorization: `Bearer ${freshToken}` },
      },
    },
  },
  null,
  2,
)}
            </pre>
          </div>
        )}

        <div className="mt-4 space-y-2">
          {tokens.map((t) => (
            <div
              key={t.id}
              className="flex items-center justify-between rounded-xl border border-neutral-100 px-4 py-3 text-xs"
            >
              <div>
                <p className="font-bold text-[#171717]">{t.name}</p>
                <p className="font-mono text-neutral-400">
                  {t.prefix}•••••••• · Created {new Date(t.createdAt).toLocaleDateString()}
                </p>
              </div>
              <button
                onClick={() => void revokeToken(t.id)}
                className="inline-flex items-center gap-1 rounded-lg px-2.5 py-1 font-bold text-red-600 hover:bg-red-50"
              >
                <Trash2 className="h-3.5 w-3.5" /> Revoke
              </button>
            </div>
          ))}
        </div>
      </section>

      {/* Saved Addresses */}
      <section className="rounded-3xl border border-orange-100 bg-white p-6 shadow-sm sm:p-8">
        <div className="flex items-center gap-2 text-lg font-extrabold text-[#171717]">
          <MapPin className="h-5 w-5 text-[#FC8019]" />
          Saved Addresses
        </div>

        <form onSubmit={addAddress} className="mt-4 grid gap-2 sm:grid-cols-4">
          <input
            value={newLabel}
            onChange={(e) => setNewLabel(e.target.value)}
            placeholder="Label (Home/Work)"
            className="rounded-xl border border-neutral-200 px-3 py-2 text-sm outline-none focus:border-[#FC8019]"
          />
          <select
            value={newAddrCity}
            onChange={(e) => setNewAddrCity(e.target.value)}
            className="rounded-xl border border-neutral-200 px-3 py-2 text-sm outline-none focus:border-[#FC8019]"
          >
            {SUPPORTED_CITIES.map((c) => (
              <option key={c} value={c}>
                {c}
              </option>
            ))}
          </select>
          <input
            value={newAddrLine}
            onChange={(e) => setNewAddrLine(e.target.value)}
            placeholder="Street address"
            className="rounded-xl border border-neutral-200 px-3 py-2 text-sm outline-none focus:border-[#FC8019]"
          />
          <button
            type="submit"
            className="rounded-xl bg-[#FC8019] px-4 py-2 text-sm font-bold text-white"
          >
            + Add &amp; Use
          </button>
        </form>

        <div className="mt-4 grid gap-3 sm:grid-cols-2">
          {addresses.map((addr) => (
            <div
              key={addr.id}
              className={`rounded-2xl border p-4 text-xs ${
                addr.isDefault ? 'border-[#FC8019] bg-orange-50/50' : 'border-neutral-100'
              }`}
            >
              <div className="flex items-center justify-between font-bold">
                <span>{addr.label}</span>
                {addr.isDefault && (
                  <span className="rounded-full bg-[#FC8019] px-2 py-0.5 text-[10px] text-white">
                    DEFAULT
                  </span>
                )}
              </div>
              <p className="mt-1 text-neutral-600">{addr.addressLine}</p>
              <p className="text-neutral-400">
                {addr.city} ({addr.latitude.toFixed(3)}, {addr.longitude.toFixed(3)})
              </p>
            </div>
          ))}
        </div>
      </section>
    </div>
  );
}
