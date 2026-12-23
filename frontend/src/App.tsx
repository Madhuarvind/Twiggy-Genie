import React, { useEffect, useRef, useState } from 'react';
import {
  Sparkles,
  Send,
  ShoppingBag,
  Trash2,
  Plus,
  Minus,
  ShieldAlert,
  Settings,
  LogOut,
  Mic,
  MicOff,
  Volume2,
  VolumeX,
  Wrench,
  ChevronDown,
  ChevronRight,
} from 'lucide-react';
import { api } from './api';
import { AuthScreen } from './components/AuthScreen';
import { OrderTracker } from './components/OrderTracker';
import { ProfileModal } from './components/ProfileModal';
import type { Cart, ChatMessage, Order, OrderPreview, ToolTrace, User } from './types';

const QUICK_PROMPTS = [
  'Order something spicy under ₹300 that arrives in 30 mins',
  'Aaj kuch light Jain lunch mangwa do',
  'Show me top South Indian places',
  'Make it two and preview my order',
];

export default function App() {
  const [token, setToken] = useState<string | null>(() => localStorage.getItem('twiggy_token'));
  const [user, setUser] = useState<User | null>(null);
  const [cart, setCart] = useState<Cart | null>(null);
  const [orders, setOrders] = useState<Order[]>([]);
  const [messages, setMessages] = useState<ChatMessage[]>([
    {
      id: 'welcome',
      role: 'assistant',
      content:
        "Hi! I'm **Genie**, your Twiggy AI food assistant. Tell me what you're craving (in English or Hinglish), and I'll find safe options matching your diet & allergen guardrails.",
    },
  ]);
  const [input, setInput] = useState('');
  const [sending, setSending] = useState(false);
  const [showProfile, setShowProfile] = useState(false);
  const [preview, setPreview] = useState<OrderPreview | null>(null);
  const [highValueAck, setHighValueAck] = useState(false);
  const [cartError, setCartError] = useState('');
  const [expandedTools, setExpandedTools] = useState<Record<string, boolean>>({});
  const [listening, setListening] = useState(false);
  const [speakReplies, setSpeakReplies] = useState(false);
  const chatEndRef = useRef<HTMLDivElement | null>(null);
  const activeStreamsRef = useRef<Record<string, EventSource>>({});

  useEffect(() => {
    chatEndRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [messages]);

  const subscribeOrderStream = (orderId: string, authToken: string) => {
    if (activeStreamsRef.current[orderId]) return;
    const es = new EventSource(`/api/orders/${orderId}/stream?token=${encodeURIComponent(authToken)}`);
    activeStreamsRef.current[orderId] = es;
    es.onmessage = (ev) => {
      try {
        const updated: Order = JSON.parse(ev.data);
        setOrders((prev) => {
          const exists = prev.some((o) => o.order_id === updated.order_id);
          return exists ? prev.map((o) => (o.order_id === updated.order_id ? updated : o)) : [updated, ...prev];
        });
        setMessages((prev) =>
          prev.map((m) => (m.orderUpdate?.order_id === updated.order_id ? { ...m, orderUpdate: updated } : m))
        );
        if (updated.status === 'DELIVERED' || updated.status === 'CANCELLED') {
          es.close();
          delete activeStreamsRef.current[orderId];
        }
      } catch {
        // ignore parse errors
      }
    };
    es.onerror = () => {
      es.close();
      delete activeStreamsRef.current[orderId];
    };
  };

  useEffect(() => {
    if (!token) return;
    (async () => {
      try {
        const [prof, c, ord] = await Promise.all([
          api.getProfile(token),
          api.getCart(token),
          api.getOrders(token),
        ]);
        setUser(prof.user);
        setCart(c);
        setOrders(ord.orders);
        ord.orders
          .filter((o) => !['DELIVERED', 'CANCELLED'].includes(o.status))
          .forEach((o) => subscribeOrderStream(o.order_id, token));
      } catch {
        localStorage.removeItem('twiggy_token');
        setToken(null);
      }
    })();
    return () => {
      Object.values(activeStreamsRef.current).forEach((es) => es.close());
      activeStreamsRef.current = {};
    };
  }, [token]);

  const handleAuthSuccess = (newToken: string, newUser: User) => {
    localStorage.setItem('twiggy_token', newToken);
    setToken(newToken);
    setUser(newUser);
  };

  const handleLogout = () => {
    localStorage.removeItem('twiggy_token');
    setToken(null);
    setUser(null);
    setCart(null);
    setOrders([]);
  };

  const sendMessage = async (textOverride?: string) => {
    const text = (textOverride ?? input).trim();
    if (!text || !token || sending) return;

    const userMsg: ChatMessage = { id: `u_${Date.now()}`, role: 'user', content: text };
    const assistantId = `a_${Date.now()}`;
    const historyPayload = messages
      .filter((m) => m.id !== 'welcome')
      .map((m) => ({ role: m.role, content: m.content }));

    setMessages((prev) => [...prev, userMsg, { id: assistantId, role: 'assistant', content: '', toolTraces: [] }]);
    if (!textOverride) setInput('');
    setSending(true);

    try {
      const resp = await fetch('/api/chat', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({ message: text, history: historyPayload }),
      });

      if (!resp.ok || !resp.body) {
        throw new Error(`Chat failed (${resp.status})`);
      }

      const reader = resp.body.getReader();
      const decoder = new TextDecoder();
      let buffer = '';
      let fullReply = '';
      const traces: ToolTrace[] = [];

      while (true) {
        const { done, value } = await reader.read();
        if (done) break;
        buffer += decoder.decode(value, { stream: true });
        const lines = buffer.split('\n\n');
        buffer = lines.pop() || '';

        for (const block of lines) {
          const line = block.trim();
          if (!line.startsWith('data:')) continue;
          const ev = JSON.parse(line.slice(5).trim());

          if (ev.type === 'tool_call') {
            traces.push({ name: ev.name, args: ev.args || {} });
            setMessages((prev) =>
              prev.map((m) => (m.id === assistantId ? { ...m, toolTraces: [...traces] } : m))
            );
          } else if (ev.type === 'tool_result') {
            const idx = traces.findLastIndex((t) => t.name === ev.name && !t.result);
            if (idx >= 0) traces[idx].result = ev.result;
            setMessages((prev) =>
              prev.map((m) => (m.id === assistantId ? { ...m, toolTraces: [...traces] } : m))
            );
          } else if (ev.type === 'cart_updated') {
            setCart(ev.cart);
            setPreview(null);
          } else if (ev.type === 'order_placed') {
            const placed: Order = ev.order;
            setOrders((prev) => [placed, ...prev]);
            subscribeOrderStream(placed.order_id, token);
            setMessages((prev) =>
              prev.map((m) => (m.id === assistantId ? { ...m, orderUpdate: placed } : m))
            );
          } else if (ev.type === 'text') {
            fullReply += ev.delta;
            setMessages((prev) =>
              prev.map((m) => (m.id === assistantId ? { ...m, content: fullReply } : m))
            );
          } else if (ev.type === 'done') {
            const finalContent = ev.reply || fullReply;
            setMessages((prev) =>
              prev.map((m) => (m.id === assistantId ? { ...m, content: finalContent } : m))
            );
            if (speakReplies && 'speechSynthesis' in window && finalContent) {
              window.speechSynthesis.cancel();
              window.speechSynthesis.speak(new SpeechSynthesisUtterance(finalContent));
            }
          }
        }
      }
    } catch (err) {
      setMessages((prev) =>
        prev.map((m) =>
          m.id === assistantId ? { ...m, content: `Error: ${(err as Error).message}` } : m
        )
      );
    } finally {
      setSending(false);
    }
  };

  const toggleVoiceInput = () => {
    const SR = (window as unknown as Record<string, unknown>).SpeechRecognition ||
      (window as unknown as Record<string, unknown>).webkitSpeechRecognition;
    if (!SR) {
      alert('Speech recognition is not supported in this browser.');
      return;
    }
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const recognition = new (SR as any)();
    recognition.lang = 'en-IN';
    recognition.interimResults = false;
    setListening(true);
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    recognition.onresult = (event: any) => {
      const transcript = event.results?.[0]?.[0]?.transcript || '';
      if (transcript) {
        setInput(transcript);
        sendMessage(transcript);
      }
    };
    recognition.onend = () => setListening(false);
    recognition.onerror = () => setListening(false);
    recognition.start();
  };

  const handlePreviewCheckout = async () => {
    if (!token) return;
    setCartError('');
    try {
      const p = await api.previewOrder(token);
      setPreview(p);
      setHighValueAck(false);
    } catch (e) {
      setCartError((e as Error).message);
    }
  };

  const handleConfirmPlaceOrder = async () => {
    if (!token || !preview) return;
    setCartError('');
    try {
      const placed = await api.placeOrder(token, preview.confirmation_id, highValueAck);
      setPreview(null);
      setOrders((prev) => [placed, ...prev]);
      setCart(await api.getCart(token));
      subscribeOrderStream(placed.order_id, token);
      setMessages((prev) => [
        ...prev,
        {
          id: `ord_${Date.now()}`,
          role: 'assistant',
          content: `Order **${placed.order_id}** placed from **${placed.restaurant_name}**! Tracking live updates below:`,
          orderUpdate: placed,
        },
      ]);
    } catch (e) {
      setCartError((e as Error).message);
    }
  };

  if (!token || !user) {
    return <AuthScreen onSuccess={handleAuthSuccess} />;
  }

  return (
    <div className="h-screen flex flex-col bg-stone-50">
      {/* Top Navbar */}
      <header className="h-14 bg-white border-b border-stone-200 px-4 flex items-center justify-between shrink-0">
        <div className="flex items-center gap-2.5">
          <div className="w-8 h-8 rounded-lg bg-orange-500 text-white flex items-center justify-center">
            <Sparkles className="w-4 h-4" />
          </div>
          <span className="font-bold text-stone-900">Twiggy Genie</span>
          <span className="hidden sm:inline-block text-xs px-2 py-0.5 rounded-full bg-orange-50 text-orange-700 border border-orange-200 font-medium">
            MCP-Powered
          </span>
        </div>

        <div className="flex items-center gap-2 text-xs">
          <span className="hidden md:inline text-stone-600">
            {user.city} · <strong className="uppercase">{user.diet}</strong>
            {user.allergens.length > 0 && ` · No ${user.allergens.join(', ')}`} · ₹{user.default_budget}
          </span>
          <button
            type="button"
            onClick={() => setShowProfile(true)}
            className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-stone-200 hover:bg-stone-100 text-stone-700 font-medium cursor-pointer"
          >
            <Settings className="w-3.5 h-3.5" />
            Profile / MCP
          </button>
          <button
            type="button"
            onClick={handleLogout}
            className="p-1.5 rounded-lg border border-stone-200 hover:bg-stone-100 text-stone-600 cursor-pointer"
            title="Log out"
          >
            <LogOut className="w-4 h-4" />
          </button>
        </div>
      </header>

      {/* Main 3-Column Workspace */}
      <div className="flex-1 min-h-0 grid grid-cols-1 lg:grid-cols-12">
        {/* Left: Orders & Guardrails */}
        <aside className="hidden lg:flex lg:col-span-3 flex-col border-r border-stone-200 bg-stone-50/70 p-3.5 gap-3 overflow-y-auto">
          <div className="rounded-xl bg-white border border-stone-200 p-3 space-y-1.5">
            <div className="text-xs font-semibold text-stone-700">Active Guardrails</div>
            <div className="flex flex-wrap gap-1.5 text-[11px]">
              <span className="px-2 py-0.5 rounded-full bg-emerald-50 text-emerald-700 border border-emerald-200">
                Diet: {user.diet}
              </span>
              <span className="px-2 py-0.5 rounded-full bg-blue-50 text-blue-700 border border-blue-200">
                City: {user.city}
              </span>
              {user.allergens.map((a) => (
                <span key={a} className="px-2 py-0.5 rounded-full bg-red-50 text-red-700 border border-red-200">
                  No {a}
                </span>
              ))}
            </div>
          </div>

          <div className="text-xs font-semibold text-stone-500 uppercase tracking-wider px-1">
            Orders ({orders.length})
          </div>
          <div className="space-y-2.5">
            {orders.length === 0 ? (
              <div className="text-xs text-stone-400 px-1">No orders yet. Ask Genie to order!</div>
            ) : (
              orders.map((o) => (
                <OrderTracker
                  key={o.order_id}
                  order={o}
                  onCancel={async (id) => {
                    if (!token) return;
                    const cancelled = await api.cancelOrder(token, id);
                    setOrders((prev) => prev.map((x) => (x.order_id === id ? cancelled : x)));
                  }}
                />
              ))
            )}
          </div>
        </aside>

        {/* Center: Genie Streaming Chat */}
        <main className="lg:col-span-6 flex flex-col min-h-0 bg-white">
          <div className="flex-1 overflow-y-auto p-4 space-y-4">
            {messages.map((m) => (
              <div key={m.id} className={`flex flex-col ${m.role === 'user' ? 'items-end' : 'items-start'}`}>
                <div
                  className={`max-w-[88%] rounded-2xl px-4 py-2.5 text-sm whitespace-pre-wrap leading-relaxed ${
                    m.role === 'user'
                      ? 'bg-orange-500 text-white rounded-br-sm'
                      : 'bg-stone-100 text-stone-900 rounded-bl-sm'
                  }`}
                >
                  {m.content || (sending ? 'Thinking...' : '')}
                </div>

                {m.toolTraces && m.toolTraces.length > 0 && (
                  <div className="mt-1.5 max-w-[88%] space-y-1">
                    {m.toolTraces.map((t, i) => {
                      const key = `${m.id}_${i}`;
                      const open = !!expandedTools[key];
                      return (
                        <div key={key} className="rounded-lg border border-stone-200 bg-stone-50 text-xs">
                          <button
                            type="button"
                            onClick={() => setExpandedTools((p) => ({ ...p, [key]: !open }))}
                            className="w-full px-2.5 py-1 flex items-center gap-1.5 text-stone-600 hover:text-stone-900 cursor-pointer"
                          >
                            {open ? <ChevronDown className="w-3 h-3" /> : <ChevronRight className="w-3 h-3" />}
                            <Wrench className="w-3 h-3 text-orange-500" />
                            <span className="font-mono font-medium">{t.name}</span>
                            <span className="text-stone-400 truncate">({JSON.stringify(t.args)})</span>
                          </button>
                          {open && (
                            <pre className="px-2.5 py-2 border-t border-stone-200 text-[11px] overflow-x-auto max-h-40 text-stone-700">
                              {JSON.stringify(t.result ?? { status: 'running' }, null, 2)}
                            </pre>
                          )}
                        </div>
                      );
                    })}
                  </div>
                )}

                {m.orderUpdate && (
                  <div className="mt-2 w-full max-w-sm">
                    <OrderTracker order={m.orderUpdate} />
                  </div>
                )}
              </div>
            ))}
            <div ref={chatEndRef} />
          </div>

          {/* Quick prompts + Chat Input */}
          <div className="border-t border-stone-200 p-3 space-y-2 bg-stone-50/50">
            <div className="flex gap-1.5 overflow-x-auto pb-1">
              {QUICK_PROMPTS.map((q) => (
                <button
                  key={q}
                  type="button"
                  onClick={() => sendMessage(q)}
                  disabled={sending}
                  className="shrink-0 text-xs px-2.5 py-1 rounded-full bg-white border border-stone-200 hover:border-orange-300 hover:bg-orange-50 text-stone-700 transition cursor-pointer"
                >
                  {q}
                </button>
              ))}
            </div>
            <form
              onSubmit={(e) => {
                e.preventDefault();
                sendMessage();
              }}
              className="flex items-center gap-2"
            >
              <button
                type="button"
                onClick={toggleVoiceInput}
                className={`p-2.5 rounded-xl border transition cursor-pointer ${
                  listening
                    ? 'bg-red-500 text-white border-red-500'
                    : 'bg-white border-stone-300 text-stone-600 hover:bg-stone-100'
                }`}
                title="Voice order (English / Hinglish)"
              >
                {listening ? <MicOff className="w-4 h-4" /> : <Mic className="w-4 h-4" />}
              </button>
              <button
                type="button"
                onClick={() => setSpeakReplies((s) => !s)}
                className={`p-2.5 rounded-xl border transition cursor-pointer ${
                  speakReplies
                    ? 'bg-orange-100 text-orange-700 border-orange-300'
                    : 'bg-white border-stone-300 text-stone-600 hover:bg-stone-100'
                }`}
                title="Toggle spoken replies"
              >
                {speakReplies ? <Volume2 className="w-4 h-4" /> : <VolumeX className="w-4 h-4" />}
              </button>
              <input
                type="text"
                value={input}
                onChange={(e) => setInput(e.target.value)}
                placeholder="Ask Genie to order food, swap dishes, or track an order..."
                className="flex-1 px-3.5 py-2.5 rounded-xl border border-stone-300 bg-white text-sm focus:outline-none focus:ring-2 focus:ring-orange-400"
              />
              <button
                type="submit"
                disabled={sending || !input.trim()}
                className="px-4 py-2.5 rounded-xl bg-orange-500 hover:bg-orange-600 text-white font-semibold text-sm flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
              >
                <Send className="w-4 h-4" />
                Send
              </button>
            </form>
          </div>
        </main>

        {/* Right: Live Cart Panel */}
        <aside className="lg:col-span-3 border-l border-stone-200 bg-stone-50/70 p-3.5 flex flex-col gap-3 overflow-y-auto">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2 font-bold text-stone-900">
              <ShoppingBag className="w-4 h-4 text-orange-500" />
              Live Cart
            </div>
            {cart && cart.items.length > 0 && (
              <button
                type="button"
                onClick={async () => {
                  if (!token) return;
                  setCart(await api.clearCart(token));
                  setPreview(null);
                }}
                className="text-xs text-red-600 hover:underline flex items-center gap-1 cursor-pointer"
              >
                <Trash2 className="w-3.5 h-3.5" />
                Clear
              </button>
            )}
          </div>

          {cartError && (
            <div className="text-xs bg-red-50 border border-red-200 text-red-700 rounded-lg p-2.5">{cartError}</div>
          )}

          {!cart || cart.items.length === 0 ? (
            <div className="rounded-xl border border-dashed border-stone-300 bg-white p-6 text-center text-xs text-stone-400">
              Your cart is empty. Chat with Genie to add dishes!
            </div>
          ) : (
            <div className="bg-white rounded-xl border border-stone-200 p-3.5 space-y-3 shadow-sm">
              {cart.restaurant && (
                <div className="pb-2 border-b border-stone-100">
                  <div className="text-sm font-semibold text-stone-900">{cart.restaurant.name}</div>
                  <div className="text-xs text-stone-500">
                    {cart.restaurant.city} · ETA ~{cart.estimated_eta_minutes} mins
                  </div>
                </div>
              )}

              <div className="space-y-2.5">
                {cart.items.map((item) => (
                  <div key={item.dish_id} className="flex items-center justify-between gap-2 text-xs">
                    <div className="min-w-0">
                      <div className="font-medium text-stone-900 truncate">{item.name}</div>
                      <div className="text-stone-500">₹{item.unit_price} each</div>
                    </div>
                    <div className="flex items-center gap-1.5 shrink-0">
                      <button
                        type="button"
                        onClick={async () => {
                          if (!token) return;
                          setCart(await api.updateCartItem(token, item.dish_id, item.quantity - 1));
                          setPreview(null);
                        }}
                        className="w-6 h-6 rounded border border-stone-200 flex items-center justify-center hover:bg-stone-100 cursor-pointer"
                      >
                        <Minus className="w-3 h-3" />
                      </button>
                      <span className="w-5 text-center font-semibold">{item.quantity}</span>
                      <button
                        type="button"
                        onClick={async () => {
                          if (!token) return;
                          setCart(await api.updateCartItem(token, item.dish_id, item.quantity + 1));
                          setPreview(null);
                        }}
                        className="w-6 h-6 rounded border border-stone-200 flex items-center justify-center hover:bg-stone-100 cursor-pointer"
                      >
                        <Plus className="w-3 h-3" />
                      </button>
                      <span className="w-12 text-right font-semibold">₹{item.line_total}</span>
                    </div>
                  </div>
                ))}
              </div>

              {cart.requires_high_value_confirmation && (
                <div className="rounded-lg bg-amber-50 border border-amber-200 p-2 text-xs text-amber-800 flex items-start gap-1.5">
                  <ShieldAlert className="w-4 h-4 shrink-0 mt-0.5" />
                  <span>Total exceeds ₹2,000. Extra confirmation required before placing order.</span>
                </div>
              )}

              <div className="pt-2 border-t border-stone-100 flex items-center justify-between text-sm font-bold text-stone-900">
                <span>Total</span>
                <span>₹{cart.total_amount}</span>
              </div>

              {!preview ? (
                <button
                  type="button"
                  onClick={handlePreviewCheckout}
                  className="w-full py-2.5 rounded-xl bg-orange-500 hover:bg-orange-600 text-white font-semibold text-sm transition cursor-pointer"
                >
                  Preview Order
                </button>
              ) : (
                <div className="rounded-xl bg-orange-50 border border-orange-200 p-3 space-y-2 text-xs">
                  <div className="font-semibold text-orange-900">
                    Confirm Order ({preview.confirmation_id})
                  </div>
                  <div className="text-orange-800">Deliver to: {preview.delivery_address}</div>
                  {preview.requires_high_value_confirmation && (
                    <label className="flex items-center gap-2 text-amber-900 font-medium cursor-pointer">
                      <input
                        type="checkbox"
                        checked={highValueAck}
                        onChange={(e) => setHighValueAck(e.target.checked)}
                      />
                      Confirm high-value order above ₹2,000
                    </label>
                  )}
                  <button
                    type="button"
                    onClick={handleConfirmPlaceOrder}
                    disabled={preview.requires_high_value_confirmation && !highValueAck}
                    className="w-full py-2 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white font-semibold cursor-pointer disabled:opacity-50"
                  >
                    Yes, Place Order (₹{preview.total_amount})
                  </button>
                </div>
              )}
            </div>
          )}
        </aside>
      </div>

      {showProfile && (
        <ProfileModal
          user={user}
          token={token}
          onClose={() => setShowProfile(false)}
          onUpdated={(u) => setUser(u)}
        />
      )}
    </div>
  );
}
