'use client';

import React, { useState } from 'react';
import { useRouter } from 'next/navigation';
import { ShieldCheck, Sparkles } from 'lucide-react';
import {
  ALLERGEN_OPTIONS,
  apiFetch,
  SUPPORTED_CITIES,
  type UserProfile,
} from '@/lib/api';
import { useApp } from '@/components/AppProvider';

export default function AuthPage() {
  const router = useRouter();
  const { setSession, showToast } = useApp();
  const [mode, setMode] = useState<'login' | 'register'>('login');
  const [submitting, setSubmitting] = useState(false);

  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [city, setCity] = useState('Delhi');
  const [address, setAddress] = useState('Connaught Place, New Delhi, India');
  const [diet, setDiet] = useState<'veg' | 'nonveg' | 'eggetarian' | 'jain'>('veg');
  const [allergens, setAllergens] = useState<string[]>(['peanut']);
  const [budget, setBudget] = useState(500);

  const toggleAllergen = (id: string) => {
    setAllergens((prev) => (prev.includes(id) ? prev.filter((a) => a !== id) : [...prev, id]));
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setSubmitting(true);
    try {
      if (mode === 'login') {
        const res = await apiFetch<{ token: string; user: UserProfile }>('/api/auth/login', {
          method: 'POST',
          body: JSON.stringify({ email, password }),
        });
        setSession(res.token, res.user);
        showToast(`Welcome back, ${res.user.name}!`, 'success');
      } else {
        const res = await apiFetch<{ token: string; user: UserProfile }>('/api/auth/register', {
          method: 'POST',
          body: JSON.stringify({ name, email, password, city, address, diet, allergens, budget }),
        });
        setSession(res.token, res.user);
        showToast(`Account created! Your safety profile is active.`, 'success');
      }
      router.push('/dashboard');
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Authentication failed.', 'error');
    } finally {
      setSubmitting(false);
    }
  };

  const fillDemo = () => {
    setMode('login');
    setEmail('demo@twiggy.dev');
    setPassword('DemoPass123!');
  };

  return (
    <div className="mx-auto max-w-xl px-4 py-12 sm:px-6">
      <div className="rounded-3xl border border-orange-100 bg-white p-8 shadow-xl shadow-orange-100/50">
        <div className="mb-6 text-center">
          <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-2xl bg-[#FC8019] text-white shadow-md shadow-orange-200">
            <Sparkles className="h-6 w-6" />
          </div>
          <h1 className="mt-4 text-2xl font-black text-[#171717]">
            {mode === 'login' ? 'Sign in to Twiggy Genie' : 'Create your safe food profile'}
          </h1>
          <p className="mt-1 text-sm text-neutral-500">
            Your diet, allergen, and budget rules travel with every MCP order.
          </p>
        </div>

        <div className="mb-6 grid grid-cols-2 rounded-xl bg-orange-50 p-1">
          <button
            type="button"
            onClick={() => setMode('login')}
            className={`rounded-lg py-2 text-sm font-bold transition ${
              mode === 'login' ? 'bg-white text-[#FC8019] shadow-sm' : 'text-neutral-500'
            }`}
          >
            Login
          </button>
          <button
            type="button"
            onClick={() => setMode('register')}
            className={`rounded-lg py-2 text-sm font-bold transition ${
              mode === 'register' ? 'bg-white text-[#FC8019] shadow-sm' : 'text-neutral-500'
            }`}
          >
            Register
          </button>
        </div>

        <form onSubmit={handleSubmit} className="space-y-4">
          {mode === 'register' && (
            <div>
              <label className="mb-1 block text-xs font-bold uppercase text-neutral-500">
                Full Name
              </label>
              <input
                required
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder="Abdullah"
                className="w-full rounded-xl border border-neutral-200 px-3.5 py-2.5 text-sm outline-none focus:border-[#FC8019]"
              />
            </div>
          )}

          <div>
            <label className="mb-1 block text-xs font-bold uppercase text-neutral-500">Email</label>
            <input
              required
              type="email"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              placeholder="you@example.com"
              className="w-full rounded-xl border border-neutral-200 px-3.5 py-2.5 text-sm outline-none focus:border-[#FC8019]"
            />
          </div>

          <div>
            <label className="mb-1 block text-xs font-bold uppercase text-neutral-500">
              Password
            </label>
            <input
              required
              type="password"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              placeholder="••••••••"
              minLength={6}
              className="w-full rounded-xl border border-neutral-200 px-3.5 py-2.5 text-sm outline-none focus:border-[#FC8019]"
            />
          </div>

          {mode === 'register' && (
            <>
              <div className="grid gap-4 sm:grid-cols-2">
                <div>
                  <label className="mb-1 block text-xs font-bold uppercase text-neutral-500">
                    City
                  </label>
                  <select
                    value={city}
                    onChange={(e) => {
                      setCity(e.target.value);
                      setAddress(`${e.target.value}, India`);
                    }}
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
                    min={100}
                    max={20000}
                    value={budget}
                    onChange={(e) => setBudget(Number(e.target.value))}
                    className="w-full rounded-xl border border-neutral-200 px-3.5 py-2.5 text-sm outline-none focus:border-[#FC8019]"
                  />
                </div>
              </div>

              <div>
                <label className="mb-1 block text-xs font-bold uppercase text-neutral-500">
                  Delivery Address
                </label>
                <input
                  required
                  value={address}
                  onChange={(e) => setAddress(e.target.value)}
                  className="w-full rounded-xl border border-neutral-200 px-3.5 py-2.5 text-sm outline-none focus:border-[#FC8019]"
                />
              </div>

              <div>
                <label className="mb-1.5 block text-xs font-bold uppercase text-neutral-500">
                  Dietary Preference
                </label>
                <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
                  {[
                    { id: 'veg', label: 'Veg' },
                    { id: 'jain', label: 'Jain' },
                    { id: 'eggetarian', label: 'Eggetarian' },
                    { id: 'nonveg', label: 'Non-Veg' },
                  ].map((opt) => (
                    <button
                      key={opt.id}
                      type="button"
                      onClick={() => setDiet(opt.id as typeof diet)}
                      className={`rounded-xl border px-3 py-2 text-xs font-bold transition ${
                        diet === opt.id
                          ? 'border-[#FC8019] bg-orange-50 text-[#FC8019]'
                          : 'border-neutral-200 text-neutral-600 hover:bg-neutral-50'
                      }`}
                    >
                      {opt.label}
                    </button>
                  ))}
                </div>
              </div>

              <div>
                <label className="mb-1.5 block text-xs font-bold uppercase text-neutral-500">
                  Allergens to Block (Server-Enforced)
                </label>
                <div className="flex flex-wrap gap-2">
                  {ALLERGEN_OPTIONS.map((a) => (
                    <button
                      key={a.id}
                      type="button"
                      onClick={() => toggleAllergen(a.id)}
                      className={`rounded-full border px-3 py-1 text-xs font-semibold transition ${
                        allergens.includes(a.id)
                          ? 'border-red-400 bg-red-50 text-red-700'
                          : 'border-neutral-200 bg-white text-neutral-600'
                      }`}
                    >
                      {allergens.includes(a.id) ? '✕ ' : ''}
                      {a.label}
                    </button>
                  ))}
                </div>
              </div>
            </>
          )}

          <button
            type="submit"
            disabled={submitting}
            className="w-full rounded-xl bg-[#FC8019] py-3 text-sm font-bold text-white shadow-md shadow-orange-200 transition hover:bg-[#e06b0a] disabled:opacity-60"
          >
            {submitting
              ? 'Please wait…'
              : mode === 'login'
                ? 'Sign in'
                : 'Create Account & Start Ordering'}
          </button>
        </form>

        <div className="mt-5 flex items-center justify-between rounded-xl border border-emerald-200 bg-emerald-50/70 px-4 py-3 text-xs text-emerald-900">
          <div className="flex items-center gap-2">
            <ShieldCheck className="h-4 w-4 text-emerald-600" />
            <span>
              Try seeded demo user: <strong>demo@twiggy.dev</strong>
            </span>
          </div>
          <button
            type="button"
            onClick={fillDemo}
            className="font-bold text-emerald-700 underline hover:text-emerald-900"
          >
            Auto-fill
          </button>
        </div>
      </div>
    </div>
  );
}
