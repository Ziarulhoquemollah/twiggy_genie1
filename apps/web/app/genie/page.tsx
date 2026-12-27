'use client';

import React, { useCallback, useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import {
  AlertTriangle,
  Bot,
  CheckCircle2,
  ChevronDown,
  ChevronRight,
  Mic,
  MicOff,
  Plus,
  Send,
  ShieldCheck,
  ShoppingBag,
  Sparkles,
  Trash2,
  Wrench,
} from 'lucide-react';
import { API_URL, apiFetch, getStoredToken, type CartData } from '@/lib/api';
import { useApp } from '@/components/AppProvider';

interface ToolTrace {
  tool: string;
  args: Record<string, unknown>;
  isError?: boolean;
  latencyMs?: number;
  summary?: unknown;
}

interface ChatMsg {
  id: string;
  role: 'user' | 'assistant';
  content: string;
  toolCalls?: ToolTrace[];
  preview?: Record<string, unknown>;
}

interface ConvSummary {
  id: string;
  title: string;
  updatedAt: string;
}

const SUGGESTIONS = [
  'Order something spicy under ₹300 that arrives in 30 minutes',
  'Get me a light Jain lunch',
  'Order my usual',
  'Kuch tikha aur sasta under 250',
];

export default function GenieChatPage() {
  const { user, cart, setCartDirect, showToast } = useApp();
  const [conversations, setConversations] = useState<ConvSummary[]>([]);
  const [activeConvId, setActiveConvId] = useState<string | null>(null);
  const [messages, setMessages] = useState<ChatMsg[]>([]);
  const [input, setInput] = useState('');
  const [sending, setSending] = useState(false);
  const [statusText, setStatusText] = useState('');
  const [pendingPreview, setPendingPreview] = useState<{
    confirmation_id?: string;
    total_amount?: number;
    requires_high_value_confirmation?: boolean;
    eta_minutes?: number;
    delivery_address?: string;
  } | null>(null);
  const [expandedTraces, setExpandedTraces] = useState<Record<string, boolean>>({});
  const [listening, setListening] = useState(false);
  const bottomRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    bottomRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [messages, statusText]);

  const loadConversations = useCallback(async () => {
    if (!user) return;
    try {
      const res = await apiFetch<{ conversations: ConvSummary[] }>('/api/genie/conversations');
      setConversations(res.conversations);
    } catch {
      // ignore
    }
  }, [user]);

  useEffect(() => {
    void loadConversations();
  }, [loadConversations]);

  const openConversation = async (convId: string) => {
    try {
      const res = await apiFetch<{
        conversation: {
          id: string;
          messages: Array<{ id: string; role: string; content: string; toolCalls?: ToolTrace[] }>;
        };
      }>(`/api/genie/conversations/${convId}`);
      setActiveConvId(convId);
      setMessages(
        res.conversation.messages
          .filter((m) => m.role === 'user' || m.role === 'assistant')
          .map((m) => ({
            id: m.id,
            role: m.role as 'user' | 'assistant',
            content: m.content,
            toolCalls: Array.isArray(m.toolCalls) ? m.toolCalls : [],
          })),
      );
      setPendingPreview(null);
    } catch {
      showToast('Could not load conversation.', 'error');
    }
  };

  const deleteConv = async (convId: string) => {
    try {
      await apiFetch(`/api/genie/conversations/${convId}`, { method: 'DELETE' });
      if (activeConvId === convId) {
        setActiveConvId(null);
        setMessages([]);
      }
      await loadConversations();
    } catch {
      // ignore
    }
  };

  const sendMessage = async (textOverride?: string) => {
    const text = (textOverride ?? input).trim();
    if (!text || sending || !user) return;

    setInput('');
    setSending(true);
    setStatusText('Connecting to Genie MCP agent…');

    const userMsgId = `u-${Date.now()}`;
    const assistantMsgId = `a-${Date.now()}`;
    setMessages((prev) => [
      ...prev,
      { id: userMsgId, role: 'user', content: text },
      { id: assistantMsgId, role: 'assistant', content: '', toolCalls: [] },
    ]);

    try {
      const token = getStoredToken();
      const res = await fetch(`${API_URL}/api/genie/chat`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Accept: 'text/event-stream',
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({
          message: text,
          conversationId: activeConvId ?? undefined,
        }),
      });

      if (!res.ok || !res.body) {
        throw new Error(`Chat request failed (${res.status})`);
      }

      const reader = res.body.getReader();
      const decoder = new TextDecoder();
      let buffer = '';

      while (true) {
        const { done, value } = await reader.read();
        if (done) break;
        buffer += decoder.decode(value, { stream: true });
        const parts = buffer.split('\n\n');
        buffer = parts.pop() ?? '';

        for (const chunk of parts) {
          const line = chunk.trim();
          if (!line.startsWith('data:')) continue;
          const rawJson = line.slice(5).trim();
          if (!rawJson) continue;
          try {
            const evt = JSON.parse(rawJson);
            if (evt.type === 'meta' && evt.conversationId) {
              setActiveConvId(evt.conversationId);
            } else if (evt.type === 'status') {
              setStatusText(evt.message);
            } else if (evt.type === 'tool_call') {
              setStatusText(`Calling MCP tool: ${evt.tool}…`);
              setMessages((prev) =>
                prev.map((m) =>
                  m.id === assistantMsgId
                    ? {
                        ...m,
                        toolCalls: [...(m.toolCalls ?? []), { tool: evt.tool, args: evt.args }],
                      }
                    : m,
                ),
              );
            } else if (evt.type === 'tool_result') {
              setMessages((prev) =>
                prev.map((m) => {
                  if (m.id !== assistantMsgId) return m;
                  const updated = [...(m.toolCalls ?? [])];
                  for (let i = updated.length - 1; i >= 0; i--) {
                    if (updated[i].tool === evt.tool && updated[i].latencyMs === undefined) {
                      updated[i] = {
                        ...updated[i],
                        isError: evt.isError,
                        latencyMs: evt.latencyMs,
                        summary: evt.summary,
                      };
                      break;
                    }
                  }
                  return { ...m, toolCalls: updated };
                }),
              );
            } else if (evt.type === 'token') {
              setMessages((prev) =>
                prev.map((m) =>
                  m.id === assistantMsgId ? { ...m, content: m.content + evt.delta } : m,
                ),
              );
            } else if (evt.type === 'cart' && evt.cart && Array.isArray(evt.cart.items)) {
              setCartDirect(evt.cart as CartData);
            } else if (evt.type === 'preview' && evt.preview) {
              setPendingPreview(evt.preview);
            } else if (evt.type === 'done') {
              setMessages((prev) =>
                prev.map((m) =>
                  m.id === assistantMsgId
                    ? { ...m, content: evt.reply, toolCalls: evt.toolCalls ?? m.toolCalls }
                    : m,
                ),
              );
              if (evt.confirmationPlaced) {
                setPendingPreview(null);
                showToast('Order placed successfully!', 'success');
              }
            }
          } catch {
            // ignore malformed chunk
          }
        }
      }
      await loadConversations();
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Genie chat error.', 'error');
      setMessages((prev) =>
        prev.map((m) =>
          m.id === assistantMsgId
            ? { ...m, content: 'Sorry, something went wrong reaching the Genie MCP server.' }
            : m,
        ),
      );
    } finally {
      setSending(false);
      setStatusText('');
    }
  };

  // Bonus: Voice input via Web Speech API
  const toggleVoice = () => {
    if (typeof window === 'undefined') return;
    const SpeechRec =
      (window as unknown as Record<string, new () => { lang: string; onresult: (e: { results: { [k: number]: { [j: number]: { transcript: string } } } }) => void; onend: () => void; start: () => void }>)
        .SpeechRecognition ||
      (window as unknown as Record<string, new () => { lang: string; onresult: (e: { results: { [k: number]: { [j: number]: { transcript: string } } } }) => void; onend: () => void; start: () => void }>)
        .webkitSpeechRecognition;
    if (!SpeechRec) {
      showToast('Voice input is not supported in this browser.', 'info');
      return;
    }
    const rec = new SpeechRec();
    rec.lang = 'en-IN';
    setListening(true);
    rec.onresult = (e) => {
      const transcript = e.results[0][0].transcript;
      setInput((prev) => (prev ? `${prev} ${transcript}` : transcript));
    };
    rec.onend = () => setListening(false);
    rec.start();
  };

  if (!user) {
    return (
      <div className="mx-auto max-w-2xl px-4 py-16 text-center">
        <div className="rounded-3xl border border-orange-100 bg-white p-10 shadow-lg">
          <Sparkles className="mx-auto h-10 w-10 text-[#FC8019]" />
          <h1 className="mt-4 text-2xl font-black">Sign in to chat with Genie AI</h1>
          <p className="mt-2 text-sm text-neutral-500">
            Genie uses your authenticated profile to enforce diet, allergens, budget, and secure confirmation IDs over MCP.
          </p>
          <Link
            href="/auth"
            className="mt-6 inline-block rounded-xl bg-[#FC8019] px-6 py-3 text-sm font-bold text-white"
          >
            Sign in / Register
          </Link>
        </div>
      </div>
    );
  }

  return (
    <div className="mx-auto grid h-[calc(100vh-4rem)] max-w-[1440px] grid-cols-1 overflow-hidden lg:grid-cols-[260px_1fr_320px]">
      {/* Left Sidebar: Conversations */}
      <aside className="hidden flex-col border-r border-orange-100 bg-white p-4 lg:flex">
        <button
          onClick={() => {
            setActiveConvId(null);
            setMessages([]);
            setPendingPreview(null);
          }}
          className="flex w-full items-center justify-center gap-2 rounded-xl bg-[#171717] py-2.5 text-sm font-bold text-white transition hover:bg-[#FC8019]"
        >
          <Plus className="h-4 w-4" />
          New Genie Chat
        </button>

        <div className="mt-5 flex-1 space-y-1.5 overflow-y-auto">
          <p className="px-2 text-[11px] font-bold uppercase tracking-wider text-neutral-400">
            History
          </p>
          {conversations.length === 0 ? (
            <p className="px-2 text-xs text-neutral-400">No conversations yet.</p>
          ) : (
            conversations.map((c) => (
              <div
                key={c.id}
                className={`group flex items-center justify-between rounded-xl px-3 py-2 text-xs font-medium transition ${
                  activeConvId === c.id
                    ? 'bg-orange-50 text-[#FC8019]'
                    : 'text-neutral-600 hover:bg-neutral-50'
                }`}
              >
                <button
                  onClick={() => void openConversation(c.id)}
                  className="flex-1 truncate text-left"
                >
                  {c.title}
                </button>
                <button
                  onClick={() => void deleteConv(c.id)}
                  className="ml-1 hidden text-neutral-400 hover:text-red-500 group-hover:block"
                  title="Delete"
                >
                  <Trash2 className="h-3.5 w-3.5" />
                </button>
              </div>
            ))
          )}
        </div>

        <div className="mt-4 rounded-xl border border-emerald-200 bg-emerald-50 p-3 text-xs text-emerald-900">
          <div className="flex items-center gap-1.5 font-bold">
            <ShieldCheck className="h-4 w-4 text-emerald-600" />
            Active Safety Profile
          </div>
          <p className="mt-1">Diet: <strong className="capitalize">{user.diet}</strong></p>
          <p>Allergens: <strong>{user.allergens.length ? user.allergens.join(', ') : 'None'}</strong></p>
          <p>Budget: <strong>₹{user.budget}</strong></p>
        </div>
      </aside>

      {/* Center: Chat */}
      <section className="flex h-full flex-col overflow-hidden bg-[#FFF9F2]">
        <div className="flex-1 space-y-5 overflow-y-auto p-4 sm:p-6">
          {messages.length === 0 ? (
            <div className="mx-auto mt-10 max-w-xl text-center">
              <div className="mx-auto flex h-14 w-14 items-center justify-center rounded-2xl bg-gradient-to-br from-[#FC8019] to-amber-400 text-white shadow-lg shadow-orange-200">
                <Bot className="h-7 w-7" />
              </div>
              <h1 className="mt-4 text-2xl font-black text-[#171717]">
                Hi {user.name}, what are you craving?
              </h1>
              <p className="mt-2 text-sm text-neutral-500">
                I call Twiggy&apos;s real <strong>/mcp</strong> tools to search safe restaurants, preview your cart, and never place an order without your explicit confirmation.
              </p>
              <div className="mt-6 grid gap-2 sm:grid-cols-2">
                {SUGGESTIONS.map((s) => (
                  <button
                    key={s}
                    onClick={() => void sendMessage(s)}
                    className="rounded-xl border border-orange-200/80 bg-white px-4 py-3 text-left text-xs font-semibold text-[#171717] shadow-sm transition hover:border-[#FC8019] hover:bg-orange-50"
                  >
                    &ldquo;{s}&rdquo;
                  </button>
                ))}
              </div>
            </div>
          ) : (
            messages.map((m) => (
              <div
                key={m.id}
                className={`flex ${m.role === 'user' ? 'justify-end' : 'justify-start'}`}
              >
                <div
                  className={`max-w-2xl rounded-2xl px-4 py-3 text-sm leading-relaxed shadow-sm ${
                    m.role === 'user'
                      ? 'bg-[#171717] text-white'
                      : 'border border-orange-100 bg-white text-[#171717]'
                  }`}
                >
                  {/* Collapsible MCP Tool-call trace (G1) */}
                  {m.role === 'assistant' && m.toolCalls && m.toolCalls.length > 0 && (
                    <div className="mb-3 rounded-xl border border-orange-100 bg-[#FFF9F2] p-2">
                      <button
                        onClick={() =>
                          setExpandedTraces((prev) => ({ ...prev, [m.id]: !prev[m.id] }))
                        }
                        className="flex w-full items-center gap-1.5 text-[11px] font-bold text-[#FC8019]"
                      >
                        <Wrench className="h-3.5 w-3.5" />
                        <span>{m.toolCalls.length} MCP tool call(s)</span>
                        {expandedTraces[m.id] ? (
                          <ChevronDown className="ml-auto h-3.5 w-3.5" />
                        ) : (
                          <ChevronRight className="ml-auto h-3.5 w-3.5" />
                        )}
                      </button>
                      {expandedTraces[m.id] && (
                        <div className="mt-2 space-y-1.5 border-t border-orange-100 pt-2">
                          {m.toolCalls.map((tc, i) => (
                            <div
                              key={i}
                              className="rounded-lg bg-white p-2 font-mono text-[10px] text-neutral-700"
                            >
                              <div className="flex items-center justify-between font-bold">
                                <span className={tc.isError ? 'text-red-600' : 'text-emerald-700'}>
                                  {tc.tool}({JSON.stringify(tc.args)})
                                </span>
                                {tc.latencyMs !== undefined && (
                                  <span className="text-neutral-400">{tc.latencyMs}ms</span>
                                )}
                              </div>
                            </div>
                          ))}
                        </div>
                      )}
                    </div>
                  )}
                  <div className="whitespace-pre-wrap">{m.content || (sending ? '…' : '')}</div>
                </div>
              </div>
            ))
          )}

          {statusText && (
            <div className="flex items-center gap-2 text-xs font-semibold text-[#FC8019] animate-pulse-soft">
              <Sparkles className="h-3.5 w-3.5" />
              {statusText}
            </div>
          )}
          <div ref={bottomRef} />
        </div>

        {/* Input bar */}
        <div className="border-t border-orange-100 bg-white p-3 sm:p-4">
          <form
            onSubmit={(e) => {
              e.preventDefault();
              void sendMessage();
            }}
            className="flex items-center gap-2 rounded-2xl border border-orange-200 bg-[#FFF9F2] p-1.5"
          >
            <button
              type="button"
              onClick={toggleVoice}
              title="Voice input"
              className={`flex h-10 w-10 shrink-0 items-center justify-center rounded-xl transition ${
                listening
                  ? 'bg-red-500 text-white'
                  : 'text-neutral-500 hover:bg-orange-100 hover:text-[#FC8019]'
              }`}
            >
              {listening ? <MicOff className="h-4 w-4" /> : <Mic className="h-4 w-4" />}
            </button>
            <input
              value={input}
              onChange={(e) => setInput(e.target.value)}
              placeholder="Ask Genie in English or Hinglish…"
              className="flex-1 bg-transparent px-2 text-sm outline-none placeholder:text-neutral-400"
            />
            <button
              type="submit"
              disabled={sending || !input.trim()}
              className="flex h-10 items-center gap-1.5 rounded-xl bg-[#FC8019] px-4 text-sm font-bold text-white transition hover:bg-[#e06b0a] disabled:opacity-50"
            >
              <Send className="h-4 w-4" />
              Send
            </button>
          </form>
        </div>
      </section>

      {/* Right Sidebar: Live Cart & Confirmation Preview */}
      <aside className="hidden flex-col border-l border-orange-100 bg-white p-4 lg:flex">
        <div className="flex items-center justify-between">
          <h2 className="flex items-center gap-2 text-sm font-extrabold text-[#171717]">
            <ShoppingBag className="h-4 w-4 text-[#FC8019]" />
            Live Cart Preview
          </h2>
          <Link href="/cart" className="text-xs font-bold text-[#FC8019] hover:underline">
            Edit
          </Link>
        </div>

        {!cart || cart.items.length === 0 ? (
          <div className="mt-8 rounded-2xl border border-dashed border-orange-200 p-6 text-center text-xs text-neutral-500">
            Your cart is empty. Ask Genie to recommend safe dishes!
          </div>
        ) : (
          <div className="mt-4 flex flex-1 flex-col overflow-hidden">
            <div className="rounded-xl bg-orange-50 px-3 py-2 text-xs font-bold text-[#171717]">
              {cart.restaurant?.name} · {cart.eta_minutes} min ETA
            </div>
            <div className="mt-3 flex-1 space-y-2.5 overflow-y-auto">
              {cart.items.map((item) => (
                <div
                  key={item.item_id}
                  className="flex items-center justify-between rounded-xl border border-neutral-100 p-3 text-xs"
                >
                  <div className="min-w-0 pr-2">
                    <p className="truncate font-bold text-[#171717]">{item.dish_name}</p>
                    <p className="text-neutral-500">
                      {item.quantity} × ₹{item.unit_price}
                    </p>
                  </div>
                  <span className="font-bold text-[#171717]">₹{item.total_price}</span>
                </div>
              ))}
            </div>

            <div className="mt-4 space-y-1.5 border-t border-orange-100 pt-3 text-xs">
              <div className="flex justify-between text-neutral-600">
                <span>Subtotal</span>
                <span>₹{cart.subtotal}</span>
              </div>
              <div className="flex justify-between text-neutral-600">
                <span>Delivery Fee</span>
                <span>{cart.delivery_fee === 0 ? 'FREE' : `₹${cart.delivery_fee}`}</span>
              </div>
              <div className="flex justify-between pt-1 text-sm font-black text-[#171717]">
                <span>Total</span>
                <span>₹{cart.total_amount}</span>
              </div>
            </div>

            {cart.requires_high_value_confirmation && (
              <div className="mt-3 flex items-start gap-2 rounded-xl border border-amber-300 bg-amber-50 p-2.5 text-[11px] font-semibold text-amber-900">
                <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0 text-amber-600" />
                Total exceeds ₹2,000. Explicit extra confirmation required.
              </div>
            )}

            {pendingPreview?.confirmation_id && (
              <div className="mt-3 rounded-xl border border-emerald-200 bg-emerald-50 p-3">
                <div className="flex items-center gap-1.5 text-xs font-bold text-emerald-800">
                  <CheckCircle2 className="h-4 w-4 text-emerald-600" />
                  Preview Ready
                </div>
                <p className="mt-1 truncate font-mono text-[10px] text-emerald-700">
                  {pendingPreview.confirmation_id}
                </p>
                <button
                  onClick={() =>
                    void sendMessage(
                      pendingPreview.requires_high_value_confirmation
                        ? 'Yes, I confirm this order above ₹2,000'
                        : 'Yes, place the order',
                    )
                  }
                  disabled={sending}
                  className="mt-2.5 w-full rounded-xl bg-emerald-600 py-2 text-xs font-bold text-white transition hover:bg-emerald-700"
                >
                  {pendingPreview.requires_high_value_confirmation
                    ? 'Confirm High-Value Order (>₹2,000)'
                    : 'Confirm & Place Order'}
                </button>
              </div>
            )}
          </div>
        )}
      </aside>
    </div>
  );
}
