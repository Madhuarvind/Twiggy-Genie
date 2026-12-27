import { cuisinePhoto, foodPhotos, photoCreditsUrl } from './foodPhotography';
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
  MessageSquare,
  SlidersHorizontal,
  Terminal,
  Users,
  Activity,
  Store,
  Receipt,
} from 'lucide-react';
import { api, intelligenceApi } from './api';
import { AuthScreen } from './components/AuthScreen';
import { ChatMessageContent } from './components/ChatMessageContent';
import { CartRecoveryCard } from './components/CartRecoveryCard';
import { GroupOrderPanel } from './components/GroupOrderPanel';
import { OrdersPage } from './components/OrdersPage';
import { InsightsPanel } from './components/InsightsPanel';
import { McpPlayground } from './components/McpPlayground';
import { MealPlannerPanel } from './components/MealPlannerPanel';
import { LandingPage } from './components/LandingPage';
import { OrderTracker } from './components/OrderTracker';
import { RestaurantsPage } from './components/RestaurantsPage';
import { ProfileModal } from './components/ProfileModal';
import { SafetyShield } from './components/SafetyShield';
import { SmartMatchPanel } from './components/SmartMatchPanel';
import type { Cart, ChatMessage, Order, OrderPreview, ShieldStatus, ToolTrace, User } from './types';

const QUICK_PROMPTS = [
  'Order something spicy under ₹300 that arrives in 30 mins',
  'Aaj kuch light Jain lunch mangwa do',
  'Show me top South Indian places',
  'Make it two and preview my order',
];

type TabId = 'chat' | 'match' | 'restaurants' | 'orders' | 'group' | 'mcp' | 'insights';

const PAGE_META: Record<TabId, { eyebrow: string; title: string; description: string }> = {
  match: { eyebrow: 'DISCOVER', title: 'Find your next favorite meal.', description: 'Curated matches based on your profile.' },
  chat: { eyebrow: 'CONCIERGE', title: 'What are you craving?', description: 'Your personal food concierge, powered by safe commerce tools.' },
  restaurants: { eyebrow: 'RESTAURANTS', title: 'Explore your city.', description: 'Browse menus, compare prices and discover dishes matched to your dietary profile.' },
  orders: { eyebrow: 'YOUR ORDERS', title: 'Every order, in one place.', description: 'Track, review, cancel eligible orders and reorder your favorite meals.' },
  group: { eyebrow: 'TOGETHER', title: 'Good food, great company.', description: 'Share a basket and split the cost with your friends.' },
  mcp: { eyebrow: 'DEVELOPER', title: 'Connect your assistant.', description: 'Explore live authenticated MCP tools, resources, prompts and workflow responses.' },
  insights: { eyebrow: 'OBSERVABILITY', title: 'Intelligence you can inspect.', description: 'Review user-scoped execution telemetry, safety decisions and benchmark evidence.' },
};

export default function App() {
  const [token, setToken] = useState<string | null>(() => localStorage.getItem('twiggy_token'));
  const [user, setUser] = useState<User | null>(null);
  const [cart, setCart] = useState<Cart | null>(null);
  const [shield, setShield] = useState<ShieldStatus | null>(null);
  const [orders, setOrders] = useState<Order[]>([]);
  const [activeTab, setActiveTab] = useState<TabId>('match');
  const [authMode, setAuthMode] = useState<'login' | 'signup' | null>(null);
  const [demoLoading, setDemoLoading] = useState(false);
  const [messages, setMessages] = useState<ChatMessage[]>([
    {
      id: 'welcome',
      role: 'assistant',
      content:
        "Hi! I'm **Genie**, your Twiggy AI food concierge. Tell me what you're craving in English, Hindi, Hinglish, or Tamil—I'll optimize for your budget, ETA, and safety guardrails.",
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
  const [voiceLang, setVoiceLang] = useState<'en-IN' | 'hi-IN' | 'ta-IN'>('en-IN');
  const [metrics, setMetrics] = useState({ toolCalls: 0, lastLatencyMs: 0, tokens: 0 });
  const chatEndRef = useRef<HTMLDivElement | null>(null);
  const activeStreamsRef = useRef<Record<string, EventSource>>({});

  useEffect(() => {
    if (activeTab === "chat") chatEndRef.current?.scrollIntoView({ behavior: "smooth", block: "nearest" });
  }, [messages, activeTab]);

  const refreshShield = async (authToken: string) => {
    try {
      setShield(await intelligenceApi.getShieldStatus(authToken));
    } catch {
      // ignore
    }
  };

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
        // ignore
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
        const [prof, c, ord, sh] = await Promise.all([
          api.getProfile(token),
          api.getCart(token),
          api.getOrders(token),
          intelligenceApi.getShieldStatus(token),
        ]);
        setUser(prof.user);
        setCart(c);
        setOrders(ord.orders);
        setShield(sh);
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
    setShield(null);
    setOrders([]);
    setPreview(null);
    setHighValueAck(false);
    setCartError('');
    setMessages(prev => prev.filter(m => m.id === 'welcome'));
    setInput('');
    setExpandedTools({});
    setMetrics({ toolCalls: 0, lastLatencyMs: 0, tokens: 0 });
    setActiveTab('match');
    setAuthMode(null);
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
    setActiveTab('chat');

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
            refreshShield(token);
          } else if (ev.type === 'order_placed') {
            const placed: Order = ev.order;
            setOrders((prev) => [placed, ...prev]);
            subscribeOrderStream(placed.order_id, token);
            setMessages((prev) =>
              prev.map((m) => (m.id === assistantId ? { ...m, orderUpdate: placed } : m))
            );
            refreshShield(token);
          } else if (ev.type === 'text') {
            fullReply += ev.delta;
            setMessages((prev) =>
              prev.map((m) => (m.id === assistantId ? { ...m, content: fullReply } : m))
            );
          } else if (ev.type === 'done') {
            const finalContent = ev.reply || fullReply;
            const totalTok = (ev.usage?.input_tokens || 0) + (ev.usage?.output_tokens || 0);
            setMetrics((prev) => ({
              toolCalls: prev.toolCalls + (ev.tool_calls?.length || 0),
              lastLatencyMs: ev.latency_ms || 0,
              tokens: prev.tokens + totalTok,
            }));
            setMessages((prev) =>
              prev.map((m) => (m.id === assistantId ? { ...m, content: finalContent } : m))
            );
            if (speakReplies && 'speechSynthesis' in window && finalContent) {
              window.speechSynthesis.cancel();
              const utt = new SpeechSynthesisUtterance(finalContent);
              utt.lang = voiceLang;
              window.speechSynthesis.speak(utt);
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
    recognition.lang = voiceLang;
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
      refreshShield(token);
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
    return authMode ? <AuthScreen initialMode={authMode} onSuccess={handleAuthSuccess} /> : <LandingPage demoLoading={demoLoading} onGetStarted={setAuthMode} onDemoLogin={async () => { setDemoLoading(true); try { const res = await api.login('demo@twiggy.in', 'twiggy123'); handleAuthSuccess(res.token, res.user); } finally { setDemoLoading(false); } }} />;
  }

  return (
    <div className={`genie-shell page-${activeTab}`}>
      {/* Top Navbar */}
      <header className="genie-header">
        <div className="flex items-center gap-2.5">
          <div className="w-8 h-8 rounded-xl bg-[#FC8019] text-white flex items-center justify-center shadow-sm">
            <Sparkles className="w-4 h-4" />
          </div>
          <div>
            <span className="font-extrabold text-[#111827] tracking-tight" style={{ fontFamily: "'Plus Jakarta Sans', sans-serif" }}>
              twiggy<span className="text-[#FC8019]">genie</span>
            </span>
            <span className="hidden xl:inline-block ml-2 text-[11px] text-[#64748B]">
              Cravings understood. Choices perfected.
            </span>
          </div>
        </div>

        {/* Workspace Navigation Tabs */}
        <nav className="genie-nav">
          {[
            { id: 'chat', label: 'Genie AI', icon: MessageSquare },
            { id: 'match', label: 'Discover', icon: SlidersHorizontal },
            { id: 'restaurants', label: 'Restaurants', icon: Store },
            { id: 'orders', label: 'Orders', icon: Receipt },
            { id: 'group', label: 'Group Order', icon: Users },
            { id: 'mcp', label: 'MCP Connect', icon: Terminal },
            { id: 'insights', label: 'Insights', icon: Activity },
          ].map((t) => {
            const Icon = t.icon;
            const active = activeTab === t.id;
            return (
              <button
                key={t.id}
                type="button"
                aria-current={active ? "page" : undefined}
                onClick={() => setActiveTab(t.id as TabId)}
                className={`px-3 py-1.5 rounded-lg flex items-center gap-1.5 transition cursor-pointer ${
                  active ? 'bg-white text-[#111827] shadow-sm' : 'text-[#64748B] hover:text-[#111827]'
                }`}
              >
                <Icon className={`w-3.5 h-3.5 ${active ? 'text-[#FC8019]' : ''}`} />
                <span className="hidden sm:inline">{t.label}</span>
              </button>
            );
          })}
        </nav>

        <div className="flex items-center gap-2 text-xs">
          <button
            type="button"
            onClick={() => setShowProfile(true)}
            className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-xl border border-stone-200 hover:bg-stone-100 text-[#111827] font-semibold cursor-pointer"
          >
            <Settings className="w-3.5 h-3.5 text-[#64748B]" />
            <span className="hidden md:inline">{user.city} · {user.diet.toUpperCase()}</span>
          </button>
          <button
            type="button"
            onClick={handleLogout}
            className="p-1.5 rounded-xl border border-stone-200 hover:bg-stone-100 text-[#64748B] cursor-pointer"
            title="Log out"
          >
            <LogOut className="w-4 h-4" />
          </button>
        </div>
      </header>

      {/* Main 3-Column Workspace */}
      <div className="genie-workspace">
        {/* Left: Genie Insights & Order Companion */}
        <aside className="genie-sidebar">
          <div className="genie-side-menu"><span className="genie-eyebrow">EXPLORE</span>{[{id:"match",label:"Discover meals",icon:ShoppingBag},{id:"chat",label:"Ask Genie",icon:MessageSquare},{id:"restaurants",label:"Restaurants",icon:Store},{id:"orders",label:"Your orders",icon:Receipt},{id:"group",label:"Group orders",icon:Users},{id:"mcp",label:"MCP Connect",icon:Terminal},{id:"insights",label:"Insights",icon:Activity}].map(({id,label,icon:Icon}) => <button key={id} type="button" aria-current={activeTab===id?"page":undefined} onClick={()=>setActiveTab(id as TabId)}><Icon size={18}/>{label}</button>)}</div>
          <div className="rounded-2xl bg-white border border-stone-200 p-3.5 space-y-2 shadow-sm">
            <div className="flex items-center justify-between">
              <span className="text-xs font-bold text-[#111827] flex items-center gap-1.5">
                <Activity className="w-3.5 h-3.5 text-[#FC8019]" />
                Genie Insights
              </span>
              <span className="text-[10px] font-mono text-[#64748B]">OBSERVABILITY</span>
            </div>
            <div className="grid grid-cols-3 gap-2 text-center">
              <div className="rounded-xl bg-stone-50 p-2">
                <div className="text-sm font-extrabold text-[#111827]">{metrics.toolCalls}</div>
                <div className="text-[10px] text-[#64748B]">MCP Tools</div>
              </div>
              <div className="rounded-xl bg-stone-50 p-2">
                <div className="text-sm font-extrabold text-[#111827]">{metrics.lastLatencyMs}ms</div>
                <div className="text-[10px] text-[#64748B]">Last Turn</div>
              </div>
              <div className="rounded-xl bg-stone-50 p-2">
                <div className="text-sm font-extrabold text-[#111827]">{metrics.tokens}</div>
                <div className="text-[10px] text-[#64748B]">Tokens</div>
              </div>
            </div>
          </div>

          <div className="text-xs font-bold text-[#64748B] uppercase tracking-wider px-1">
            Order Companion ({orders.length})
          </div>
          <div className="space-y-2.5">
            {orders.length === 0 ? (
              <div className="text-xs text-[#64748B] px-1">No orders yet. Ask Genie or use Smart Match!</div>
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

        {/* Center: Tabbed Workspace */}
        <main key={activeTab} className="genie-main">
          {activeTab === "match" && <section className="genie-hero-v2"><div><span className="genie-eyebrow">TWIGGY GENIE · AI FOOD CONCIERGE</span><h1>Cravings understood.<br /><em>Choices perfected.</em></h1><p className="text-sm text-[#6b5344] max-w-md leading-relaxed">Discover studio-curated Indian dishes matched to your taste, budget, delivery ETA, and verified safety guardrails.</p><div className="flex flex-wrap gap-2.5 mt-4"><button type="button" onClick={() => setActiveTab("chat")} className="inline-flex items-center gap-2 rounded-full bg-[#FC8019] hover:bg-[#e56d0f] text-white text-xs font-bold px-5 py-2.5 shadow-md shadow-[#FC8019]/25 cursor-pointer transition">Ask Genie <Sparkles size={14} /></button><button type="button" onClick={() => setActiveTab("insights")} className="inline-flex items-center gap-1.5 rounded-full bg-white/90 hover:bg-white border border-[#ead4bd] text-[#111827] text-xs font-bold px-4 py-2.5 cursor-pointer transition">View Insights</button></div><div className="genie-hero-trust"><span>⚡ Fast ETA</span><span>🛡️ Diet &amp; Allergen Shield</span><span>🔒 Confirm Lock</span></div></div><div className="genie-hero-stage"><div className="plate-main"><img src={foodPhotos.north.url} alt="Royal Indian Thali" className="w-full h-full object-cover rounded-full" /></div><div className="plate-side-top"><img src={foodPhotos.samosa.url} alt="Crispy Samosas" className="w-full h-full object-cover rounded-full" /></div><div className="plate-side-bot"><img src={foodPhotos.dosa.url} alt="Masala Dosa" className="w-full h-full object-cover rounded-full" /></div><div className="genie-hero-rating-card"><div className="font-extrabold text-[#111827]">★ 4.9 · 3,000+ dishes</div><div className="text-[10px] text-[#64748B]">120 restaurants · 6 cities</div></div></div></section>}
          {activeTab === 'match' && (
            <SmartMatchPanel
              token={token}
              defaultBudget={user.default_budget}
              onCartUpdated={(c) => {
                setCart(c);
                setPreview(null);
                refreshShield(token);
              }}
            />
          )}

          {activeTab === 'match' && (
            <MealPlannerPanel
              token={token}
              defaultBudget={user.default_budget}
              onCartUpdated={(c) => {
                setCart(c);
                setPreview(null);
                refreshShield(token);
              }}
            />
          )}

          {activeTab === 'match' && (
            <div className="px-7 pb-8">
              <CartRecoveryCard token={token} defaultBudget={user.default_budget} onCartUpdated={(c) => { setCart(c); setPreview(null); refreshShield(token); }} />
            </div>
          )}
          {activeTab !== "match" && <div className="genie-page-heading"><span className="genie-eyebrow">TWIGGY GENIE / {PAGE_META[activeTab].eyebrow}</span><h1>{PAGE_META[activeTab].title}</h1><p>{PAGE_META[activeTab].description}</p></div>}
          {activeTab === 'group' && <GroupOrderPanel token={token} city={user.city} />}

          {activeTab === 'mcp' && <McpPlayground token={token} onCommerceChanged={() => { setPreview(null); void api.getCart(token).then(setCart).catch(() => {}); void api.getOrders(token).then(result => { setOrders(result.orders); result.orders.filter(o => !['DELIVERED', 'CANCELLED'].includes(o.status)).forEach(o => subscribeOrderStream(o.order_id, token)); }).catch(() => {}); void refreshShield(token); }} />}
          {activeTab === 'orders' && <OrdersPage token={token} orders={orders} onOrdersChange={setOrders} onCartUpdated={(c) => { setCart(c); setPreview(null); refreshShield(token); }} />}
          {activeTab === 'insights' && <InsightsPanel token={token} />}
          {activeTab === 'restaurants' && (
            <RestaurantsPage
              token={token}
              city={user.city}
              onCartUpdated={(c) => {
                setCart(c);
                setPreview(null);
                refreshShield(token);
              }}
            />
          )}

          {activeTab === 'chat' && (
            <>
              <div className="flex-1 overflow-y-auto p-4 space-y-4">
                {messages.map((m) => (
                  <div key={m.id} className={`flex flex-col ${m.role === 'user' ? 'items-end' : 'items-start'}`}>
                    <div
                      className={`max-w-[94%] min-w-0 rounded-2xl px-4 py-3 text-sm leading-relaxed ${
                        m.role === 'user'
                          ? 'bg-[#FC8019] text-white rounded-br-sm shadow-sm whitespace-pre-wrap break-words'
                          : 'bg-white border border-stone-200 text-[#111827] rounded-bl-sm shadow-sm'
                      }`}
                    >
                      {m.role === 'assistant' && m.content ? <ChatMessageContent content={m.content} /> : m.content || (sending ? 'Thinking...' : '')}
                    </div>

                    {m.toolTraces && m.toolTraces.length > 0 && (
                      <div className="mt-1.5 max-w-[88%] space-y-1">
                        {m.toolTraces.map((t, i) => {
                          const key = `${m.id}_${i}`;
                          const open = !!expandedTools[key];
                          return (
                            <div key={key} className="rounded-xl border border-stone-200 bg-stone-50 text-xs">
                              <button
                                type="button"
                                onClick={() => setExpandedTools((p) => ({ ...p, [key]: !open }))}
                                className="w-full px-2.5 py-1 flex items-center gap-1.5 text-[#64748B] hover:text-[#111827] cursor-pointer"
                              >
                                {open ? <ChevronDown className="w-3 h-3" /> : <ChevronRight className="w-3 h-3" />}
                                <Wrench className="w-3 h-3 text-[#FC8019]" />
                                <span className="font-mono font-semibold text-[#111827]">{t.name}</span>
                                <span className="text-[#64748B] truncate">({JSON.stringify(t.args)})</span>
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

              <div className="border-t border-stone-200 p-3 space-y-2 bg-stone-50/50">
                <div className="flex gap-1.5 overflow-x-auto pb-1">
                  {QUICK_PROMPTS.map((q) => (
                    <button
                      key={q}
                      type="button"
                      onClick={() => sendMessage(q)}
                      disabled={sending}
                      className="shrink-0 text-xs px-2.5 py-1 rounded-full bg-white border border-stone-200 hover:border-[#FC8019] hover:bg-[#FFF7ED] text-[#111827] transition cursor-pointer"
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
                  className="flex items-center gap-1.5"
                >
                  <select
                    value={voiceLang}
                    onChange={(e) => setVoiceLang(e.target.value as typeof voiceLang)}
                    className="px-2 py-2.5 rounded-xl border border-stone-300 bg-white text-xs font-medium text-[#111827]"
                    title="Voice language"
                  >
                    <option value="en-IN">EN/Hinglish</option>
                    <option value="hi-IN">हिन्दी</option>
                    <option value="ta-IN">தமிழ்</option>
                  </select>
                  <button
                    type="button"
                    onClick={toggleVoiceInput}
                    className={`p-2.5 rounded-xl border transition cursor-pointer ${
                      listening
                        ? 'bg-red-500 text-white border-red-500'
                        : 'bg-white border-stone-300 text-[#64748B] hover:bg-stone-100'
                    }`}
                    title="Genie Live Voice"
                  >
                    {listening ? <MicOff className="w-4 h-4" /> : <Mic className="w-4 h-4" />}
                  </button>
                  <button
                    type="button"
                    onClick={() => setSpeakReplies((s) => !s)}
                    className={`p-2.5 rounded-xl border transition cursor-pointer ${
                      speakReplies
                        ? 'bg-[#FFF7ED] text-[#FC8019] border-[#FC8019]'
                        : 'bg-white border-stone-300 text-[#64748B] hover:bg-stone-100'
                    }`}
                    title="Toggle spoken replies"
                  >
                    {speakReplies ? <Volume2 className="w-4 h-4" /> : <VolumeX className="w-4 h-4" />}
                  </button>
                  <input
                    type="text"
                    value={input}
                    onChange={(e) => setInput(e.target.value)}
                    placeholder="Ask Genie in English, Hindi, Hinglish, or Tamil..."
                    className="flex-1 px-3.5 py-2.5 rounded-xl border border-stone-300 bg-white text-sm focus:outline-none focus:ring-2 focus:ring-[#FC8019]"
                  />
                  <button
                    type="submit"
                    disabled={sending || !input.trim()}
                    className="px-4 py-2.5 rounded-xl bg-[#FC8019] hover:bg-[#e57010] text-white font-semibold text-sm flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
                  >
                    <Send className="w-4 h-4" />
                    Send
                  </button>
                </form>
              </div>
            </>
          )}
        </main>

        {/* Right: Genie Safety Shield + Live Cart */}
        <aside className="genie-cart">
          <div className="genie-cart-heading"><span className="genie-eyebrow">YOUR DELIVERY</span><h2>My order</h2><p>{user.city} · {user.diet}</p></div>

          <div className="flex items-center justify-between pt-1">
            <div className="flex items-center gap-2 font-bold text-[#111827] text-sm">
              <ShoppingBag className="w-4 h-4 text-[#FC8019]" />
              Live Cart
            </div>
            {cart && cart.items.length > 0 && (
              <button
                type="button"
                onClick={async () => {
                  if (!token) return;
                  setCart(await api.clearCart(token));
                  setPreview(null);
                  refreshShield(token);
                }}
                className="text-xs text-red-600 hover:underline flex items-center gap-1 cursor-pointer"
              >
                <Trash2 className="w-3.5 h-3.5" />
                Clear
              </button>
            )}
          </div>

          {cartError && (
            <div className="text-xs bg-red-50 border border-red-200 text-red-700 rounded-xl p-2.5">{cartError}</div>
          )}

          {!cart || cart.items.length === 0 ? (
            <div className="rounded-2xl border border-dashed border-stone-300 bg-white p-5 text-center text-xs text-[#64748B]">
              <ShoppingBag size={34} className="mx-auto mb-3 text-orange-400" /><strong className="block text-stone-800 mb-1">Your basket is empty</strong>Find something delicious in Discover or ask Genie.
            </div>
          ) : (
            <div className="bg-white rounded-2xl border border-stone-200 p-3.5 space-y-3 shadow-sm">
              {cart.restaurant && (
                <div className="pb-2 border-b border-stone-100">
                  <div className="text-sm font-bold text-[#111827]">{cart.restaurant.name}</div>
                  <div className="text-xs text-[#64748B]">
                    {cart.restaurant.city} · ETA ~{cart.estimated_eta_minutes} mins
                  </div>
                </div>
              )}

              <div className="space-y-2.5">
                {cart.items.map((item) => (
                  <div key={item.dish_id} className="flex items-center justify-between gap-2 text-xs">
                    <div className="flex items-center gap-2 min-w-0">
                      <img src={cuisinePhoto(item.name, undefined, item.veg_type).url} alt={item.name} className="w-9 h-9 rounded-full object-cover border border-[#f0e2d3] shrink-0" />
                      <div className="min-w-0">
                      <div className="font-medium text-[#111827] truncate">{item.name}</div>
                      <div className="text-[#64748B]">₹{item.unit_price} each</div></div>
                    </div>
                    <div className="flex items-center gap-1.5 shrink-0">
                      <button
                        type="button"
                        onClick={async () => {
                          if (!token) return;
                          setCart(await api.updateCartItem(token, item.dish_id, item.quantity - 1));
                          setPreview(null);
                          refreshShield(token);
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
                          refreshShield(token);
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
                <div className="rounded-xl bg-amber-50 border border-amber-200 p-2 text-xs text-amber-800 flex items-start gap-1.5">
                  <ShieldAlert className="w-4 h-4 shrink-0 mt-0.5" />
                  <span>Total exceeds ₹2,000. Extra confirmation required before placing order.</span>
                </div>
              )}

              <div className="pt-2 border-t border-stone-100 flex items-center justify-between text-sm font-bold text-[#111827]">
                <span>Total</span>
                <span>₹{cart.total_amount}</span>
              </div>

              {!preview ? (
                <button
                  type="button"
                  onClick={handlePreviewCheckout}
                  className="w-full py-2.5 rounded-xl bg-[#FC8019] hover:bg-[#e57010] text-white font-semibold text-sm transition cursor-pointer"
                >
                  Preview Order
                </button>
              ) : (
                <div className="rounded-xl bg-[#FFF7ED] border border-[#FC8019]/40 p-3 space-y-2 text-xs">
                  <div className="font-semibold text-[#111827]">
                    Confirm Order ({preview.confirmation_id})
                  </div>
                  <div className="text-[#64748B]">Deliver to: {preview.delivery_address}</div>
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
                    className="w-full py-2 rounded-lg bg-[#16A34A] hover:bg-emerald-700 text-white font-semibold cursor-pointer disabled:opacity-50"
                  >
                    Yes, Place Order (₹{preview.total_amount})
                  </button>
                </div>
              )}
            </div>
          )}
          <SafetyShield shield={shield} />
        </aside>
      </div>

      {showProfile && (
        <ProfileModal
          user={user}
          token={token}
          onClose={() => setShowProfile(false)}
          onUpdated={(u) => {
            setUser(u);
            refreshShield(token);
          }}
        />
      )}
    </div>
  );
}
