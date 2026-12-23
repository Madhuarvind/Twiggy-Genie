import React from 'react';
import {
  ArrowRight,
  CheckCircle2,
  Languages,
  Lock,
  Radio,
  Search,
  ShieldCheck,
  Sparkles,
  Star,
  Terminal,
  Zap,
} from 'lucide-react';

interface LandingPageProps {
  onGetStarted: (mode: 'login' | 'signup') => void;
  onDemoLogin: () => void;
  demoLoading?: boolean;
}

const HEADING_FONT = { fontFamily: "'Plus Jakarta Sans', sans-serif" };

const PILLARS = [
  {
    id: 'genie-ai',
    name: 'Genie AI',
    badge: '4 Languages + Voice',
    description:
      'Conversational food concierge fluent in English, Hindi, Hinglish, and Tamil with hands-free voice input and spoken replies.',
    icon: Languages,
    accentBg: 'bg-[#FC8019]/10',
    accentText: 'text-[#FC8019]',
    highlight: 'Real-time SSE streaming with tool trace transparency',
  },
  {
    id: 'genie-match',
    name: 'Genie Match',
    badge: 'Deterministic Optimizer',
    description:
      'Ranks safe dishes and multi-item meal combos deterministically across rating, delivery ETA, and budget value—zero LLM guesswork.',
    icon: Zap,
    accentBg: 'bg-amber-100/80',
    accentText: 'text-amber-700',
    highlight: 'Balanced, Fastest, and Best Value scoring modes',
  },
  {
    id: 'genie-shield',
    name: 'Genie Shield',
    badge: 'Hard Safety Guardrails',
    description:
      'Server-side enforcement blocks incompatible diets, allergen conflicts, prompt-injection attempts, and unconfirmed checkouts.',
    icon: ShieldCheck,
    accentBg: 'bg-[#16A34A]/10',
    accentText: 'text-[#16A34A]',
    highlight: 'Veg / Jain / allergen filters & confirmation tokens',
  },
  {
    id: 'genie-connect',
    name: 'Genie Connect',
    badge: 'Streamable HTTP /mcp',
    description:
      'Authenticated Model Context Protocol server exposing 8 commerce tools for agents, IDEs, and custom food-ordering workflows.',
    icon: Terminal,
    accentBg: 'bg-[#111827]/10',
    accentText: 'text-[#111827]',
    highlight: 'Bearer-scoped sessions across 8 structured tools',
  },
];

const MCP_TOOLS = [
  'search_restaurants',
  'get_menu',
  'add_to_cart',
  'view_cart',
  'preview_order',
  'place_order',
  'track_order',
  'cancel_order',
];

const WORKFLOW_STEPS = [
  {
    step: '01',
    title: 'Search & Filter',
    subtitle: 'Authenticated MCP discovery',
    description:
      'Query restaurants and menus while the server enforces your diet, excluded allergens, budget ceiling, and delivery ETA.',
    icon: Search,
    chips: ['search_restaurants', 'get_menu'],
  },
  {
    step: '02',
    title: 'Preview & Confirm',
    subtitle: 'Two-step checkout guardrail',
    description:
      'Build a single-restaurant basket, generate a short-lived confirmation token, and explicitly approve high-value orders.',
    icon: CheckCircle2,
    chips: ['add_to_cart', 'preview_order', 'place_order'],
  },
  {
    step: '03',
    title: 'Live Tracking',
    subtitle: 'Real-time fulfillment updates',
    description:
      'Follow kitchen prep to doorstep arrival over live Server-Sent Events with guarded cancellation before dispatch.',
    icon: Radio,
    chips: ['track_order', 'cancel_order'],
  },
];

export const LandingPage: React.FC<LandingPageProps> = ({
  onGetStarted,
  onDemoLogin,
  demoLoading = false,
}) => {
  return (
    <div className="min-h-screen bg-[#FFF8F1] text-[#111827] flex flex-col">
      {/* Sticky Public Header */}
      <header className="sticky top-0 z-30 bg-[#FFF8F1]/90 backdrop-blur-md border-b border-[#f0e2d3]">
        <div className="max-w-7xl mx-auto px-5 sm:px-8 h-18 py-3.5 flex items-center justify-between gap-4">
          <a href="#top" className="flex items-center gap-2.5 shrink-0">
            <span className="w-9 h-9 rounded-xl bg-[#FC8019] text-white flex items-center justify-center shadow-sm shadow-[#FC8019]/25">
              <Sparkles className="w-4.5 h-4.5" />
            </span>
            <span
              className="text-lg font-extrabold tracking-tight text-[#111827]"
              style={HEADING_FONT}
            >
              twiggy<span className="text-[#FC8019]">genie</span>
            </span>
          </a>

          <nav className="hidden md:flex items-center gap-6 text-sm font-semibold text-[#64748B]">
            <a href="#architecture" className="hover:text-[#111827] transition">
              Intelligence Pillars
            </a>
            <a href="#how-it-works" className="hover:text-[#111827] transition">
              How It Works
            </a>
            <a href="#mcp-tools" className="hover:text-[#111827] transition">
              MCP Tools
            </a>
          </nav>

          <div className="flex items-center gap-2.5">
            <button
              type="button"
              onClick={() => onGetStarted('login')}
              className="px-4 sm:px-5 py-2 rounded-full border border-[#e5d5c5] bg-white hover:bg-[#fff3e6] text-[#111827] text-xs sm:text-sm font-bold transition cursor-pointer"
            >
              Log In
            </button>
            <button
              type="button"
              onClick={() => onGetStarted('signup')}
              className="px-4 sm:px-5 py-2 rounded-full bg-[#FC8019] hover:bg-[#e56d0f] text-white text-xs sm:text-sm font-bold shadow-sm shadow-[#FC8019]/25 transition cursor-pointer"
            >
              Sign Up
            </button>
          </div>
        </div>
      </header>

      <main id="top" className="flex-1">
        {/* Hero Section */}
        <section className="relative overflow-hidden">
          <div
            aria-hidden="true"
            className="pointer-events-none absolute -top-32 -right-32 w-[480px] h-[480px] rounded-full bg-[#FC8019]/10 blur-3xl"
          />
          <div
            aria-hidden="true"
            className="pointer-events-none absolute top-40 -left-24 w-[320px] h-[320px] rounded-full bg-[#fde2c7]/60 blur-3xl"
          />

          <div className="max-w-7xl mx-auto px-5 sm:px-8 pt-12 pb-16 lg:pt-20 lg:pb-24 grid lg:grid-cols-12 gap-12 lg:gap-8 items-center">
            {/* Hero Copy */}
            <div className="lg:col-span-6 space-y-6 relative z-10">
              <div className="inline-flex items-center gap-2 px-3.5 py-1.5 rounded-full bg-white border border-[#f0dcc8] shadow-xs text-[11px] font-extrabold tracking-widest uppercase text-[#FC8019]">
                <Lock className="w-3.5 h-3.5 text-[#16A34A]" />
                Authenticated MCP Food Commerce
              </div>

              <h1
                className="text-4xl sm:text-5xl xl:text-[58px] font-extrabold leading-[1.06] tracking-[-0.035em] text-[#111827]"
                style={HEADING_FONT}
              >
                Cravings understood.{' '}
                <span className="text-[#FC8019] italic block sm:inline">
                  Choices perfected.
                </span>
              </h1>

              <p className="text-base sm:text-lg text-[#64748B] leading-relaxed max-w-xl">
                Order Indian food through chat, voice, or authenticated AI agents over Streamable
                HTTP <code className="px-1.5 py-0.5 rounded bg-[#fbe9d8] text-[#111827] text-sm font-semibold">/mcp</code>.
                Every search, menu lookup, and checkout is protected by deterministic diet,
                allergen, budget, and confirmation guardrails.
              </p>

              {/* CTAs */}
              <div className="flex flex-wrap items-center gap-3 pt-2">
                <button
                  type="button"
                  onClick={() => onGetStarted('signup')}
                  className="px-6 py-3.5 rounded-full bg-[#FC8019] hover:bg-[#e56d0f] text-white text-sm font-bold inline-flex items-center gap-2 shadow-lg shadow-[#FC8019]/25 transition cursor-pointer"
                >
                  Start Ordering
                  <ArrowRight className="w-4 h-4" />
                </button>

                <button
                  type="button"
                  onClick={onDemoLogin}
                  disabled={demoLoading}
                  className="px-6 py-3.5 rounded-full bg-white hover:bg-[#fff3e6] text-[#111827] border border-[#e5d5c5] text-sm font-bold inline-flex items-center gap-2 shadow-sm transition cursor-pointer disabled:opacity-60 disabled:cursor-wait"
                >
                  <ShieldCheck className="w-4 h-4 text-[#16A34A]" />
                  {demoLoading ? 'Launching Demo...' : 'Try Demo Account'}
                </button>

                <a
                  href="#architecture"
                  className="px-5 py-3.5 rounded-full text-[#64748B] hover:text-[#111827] hover:bg-[#f7ebe0] text-sm font-bold inline-flex items-center gap-1.5 transition"
                >
                  Explore Architecture
                </a>
              </div>

              {/* Public Product Metrics */}
              <div className="flex flex-wrap items-center gap-3 pt-3">
                {[
                  { label: '120 Restaurants · 6 Cities', tone: 'text-[#111827]' },
                  { label: 'Deterministic Safety Shield', tone: 'text-[#16A34A]' },
                  { label: '8 Authenticated MCP Tools', tone: 'text-[#64748B]' },
                ].map((item) => (
                  <span
                    key={item.label}
                    className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full bg-white/80 backdrop-blur border border-[#f0e0cf] text-xs font-semibold ${item.tone}`}
                  >
                    <span className="w-1.5 h-1.5 rounded-full bg-[#FC8019]" />
                    {item.label}
                  </span>
                ))}
              </div>
            </div>

            {/* Hero Overlapping Circular Food Showcase */}
            <div className="lg:col-span-6 relative flex items-center justify-center min-h-[340px] sm:min-h-[430px]">
              {/* Outer subtle dashed orbit ring */}
              <div
                aria-hidden="true"
                className="w-[300px] h-[300px] sm:w-[400px] sm:h-[400px] rounded-full border-2 border-dashed border-[#FC8019]/30 flex items-center justify-center relative"
              >
                {/* Main Hero Thali */}
                <div className="w-[210px] h-[210px] sm:w-[276px] sm:h-[276px] rounded-full p-2.5 bg-white border-2 border-dashed border-[#FC8019]/65 shadow-[0_24px_60px_rgba(197,77,23,0.18)] z-20 transition-transform duration-300 hover:scale-[1.03]">
                  <img
                    src="/food/ai/hero-thali.webp"
                    alt="Royal Indian Thali"
                    className="w-full h-full object-cover rounded-full"
                  />
                </div>

                {/* Top-Right Overlapping Samosa Chaat */}
                <div className="w-[116px] h-[116px] sm:w-[148px] sm:h-[148px] rounded-full p-1.5 bg-white border-2 border-dashed border-[#FC8019]/50 shadow-[0_18px_38px_rgba(17,24,39,0.16)] absolute -top-2 -right-2 sm:-top-3 sm:-right-4 z-30 transition-transform duration-300 hover:scale-105">
                  <img
                    src="/food/ai/samosa-chaat.webp"
                    alt="Crispy Samosa Chaat"
                    className="w-full h-full object-cover rounded-full"
                  />
                </div>

                {/* Bottom-Left Overlapping Masala Dosa */}
                <div className="w-[120px] h-[120px] sm:w-[154px] sm:h-[154px] rounded-full p-1.5 bg-white border-2 border-dashed border-[#FC8019]/50 shadow-[0_18px_38px_rgba(17,24,39,0.16)] absolute -bottom-3 -left-2 sm:-bottom-4 sm:-left-6 z-30 transition-transform duration-300 hover:scale-105">
                  <img
                    src="/food/ai/masala-dosa.webp"
                    alt="Crispy Masala Dosa"
                    className="w-full h-full object-cover rounded-full"
                  />
                </div>

                {/* Floating Glass Rating Badge */}
                <div className="absolute bottom-6 -right-1 sm:bottom-10 sm:-right-6 z-40 rounded-2xl px-4 py-2.5 bg-white/88 backdrop-blur-md border border-[#f0e0cf] shadow-[0_14px_34px_rgba(17,24,39,0.12)]">
                  <div className="flex items-center gap-1.5 text-sm font-extrabold text-[#111827]" style={HEADING_FONT}>
                    <Star className="w-4 h-4 fill-[#FC8019] text-[#FC8019]" />
                    <span>4.9 · 3,000+ Dishes</span>
                  </div>
                  <div className="text-[11px] font-medium text-[#64748B] mt-0.5 flex items-center gap-1.5">
                    <ShieldCheck className="w-3.5 h-3.5 text-[#16A34A]" />
                    Diet &amp; allergen verified catalog
                  </div>
                </div>
              </div>
            </div>
          </div>
        </section>

        {/* 4-Card Intelligence Pillars Grid */}
        <section
          id="architecture"
          className="max-w-7xl mx-auto px-5 sm:px-8 py-14 lg:py-20 scroll-mt-20"
        >
          <div className="flex flex-col md:flex-row md:items-end justify-between gap-4 mb-10">
            <div className="space-y-2 max-w-2xl">
              <span className="text-[11px] font-extrabold tracking-[0.16em] uppercase text-[#FC8019]">
                System Architecture
              </span>
              <h2
                className="text-3xl sm:text-4xl font-extrabold tracking-tight text-[#111827]"
                style={HEADING_FONT}
              >
                Four Intelligence Pillars
              </h2>
              <p className="text-sm sm:text-base text-[#64748B] leading-relaxed">
                Designed so language models handle intent while deterministic backend services
                enforce safety, optimization, and order state integrity.
              </p>
            </div>
            <div className="inline-flex items-center gap-2 text-xs font-bold text-[#16A34A] bg-[#16A34A]/10 px-3.5 py-2 rounded-full self-start md:self-auto">
              <ShieldCheck className="w-4 h-4" />
              Server-side enforced · Zero client bypass
            </div>
          </div>

          <div className="grid sm:grid-cols-2 lg:grid-cols-4 gap-5">
            {PILLARS.map((pillar) => {
              const Icon = pillar.icon;
              return (
                <article
                  key={pillar.id}
                  className="bg-white rounded-3xl p-6 border border-[#f0e2d3] shadow-[0_8px_24px_rgba(101,64,28,0.05)] hover:shadow-[0_18px_38px_rgba(101,64,28,0.1)] hover:border-[#f4c49c] hover:-translate-y-1 transition duration-200 flex flex-col"
                >
                  <div className="flex items-start justify-between gap-3 mb-5">
                    <div
                      className={`w-12 h-12 rounded-2xl flex items-center justify-center ${pillar.accentBg} ${pillar.accentText}`}
                    >
                      <Icon className="w-6 h-6" />
                    </div>
                    <span className="px-2.5 py-1 rounded-full bg-[#FFF8F1] border border-[#f0e2d3] text-[10px] font-bold text-[#64748B] whitespace-nowrap">
                      {pillar.badge}
                    </span>
                  </div>

                  <h3
                    className="text-xl font-extrabold text-[#111827] tracking-tight"
                    style={HEADING_FONT}
                  >
                    {pillar.name}
                  </h3>
                  <p className="text-sm text-[#64748B] leading-relaxed mt-2 flex-1">
                    {pillar.description}
                  </p>

                  <div className="mt-5 pt-4 border-t border-[#f4e8db] text-xs font-semibold text-[#111827] flex items-center gap-2">
                    <span className="w-1.5 h-1.5 rounded-full bg-[#16A34A] shrink-0" />
                    <span>{pillar.highlight}</span>
                  </div>
                </article>
              );
            })}
          </div>
        </section>

        {/* How It Works (MCP Flow) 3-Step Strip */}
        <section
          id="how-it-works"
          className="bg-white/75 border-y border-[#f0e2d3] py-14 lg:py-20 scroll-mt-20"
        >
          <div className="max-w-7xl mx-auto px-5 sm:px-8">
            <div className="text-center max-w-2xl mx-auto space-y-2 mb-12">
              <span className="text-[11px] font-extrabold tracking-[0.16em] uppercase text-[#FC8019]">
                How It Works · MCP Flow
              </span>
              <h2
                className="text-3xl sm:text-4xl font-extrabold tracking-tight text-[#111827]"
                style={HEADING_FONT}
              >
                From craving to doorstep in three guarded steps
              </h2>
            </div>

            <div className="grid md:grid-cols-3 gap-6 relative">
              {/* Connecting dashed line on desktop */}
              <div
                aria-hidden="true"
                className="hidden md:block absolute top-14 left-[18%] right-[18%] border-t-2 border-dashed border-[#FC8019]/35 pointer-events-none"
              />

              {WORKFLOW_STEPS.map((item) => {
                const Icon = item.icon;
                return (
                  <div
                    key={item.step}
                    className="relative bg-[#FFF8F1] rounded-3xl p-6 border border-[#f0e2d3] shadow-xs flex flex-col"
                  >
                    <div className="flex items-center justify-between mb-5">
                      <div className="w-12 h-12 rounded-2xl bg-[#FC8019] text-white flex items-center justify-center shadow-md shadow-[#FC8019]/25 relative z-10">
                        <Icon className="w-5 h-5" />
                      </div>
                      <span
                        className="text-3xl font-extrabold text-[#FC8019]/25 tracking-tight"
                        style={HEADING_FONT}
                      >
                        {item.step}
                      </span>
                    </div>

                    <div className="text-[11px] font-bold uppercase tracking-wider text-[#FC8019]">
                      {item.subtitle}
                    </div>
                    <h3
                      className="text-xl font-extrabold text-[#111827] mt-1"
                      style={HEADING_FONT}
                    >
                      {item.title}
                    </h3>
                    <p className="text-sm text-[#64748B] leading-relaxed mt-2 flex-1">
                      {item.description}
                    </p>

                    <div className="flex flex-wrap gap-1.5 mt-5 pt-4 border-t border-[#f0e2d3]">
                      {item.chips.map((chip) => (
                        <code
                          key={chip}
                          className="px-2.5 py-1 rounded-full bg-white border border-[#e9d8c6] text-[11px] font-semibold text-[#111827]"
                        >
                          {chip}
                        </code>
                      ))}
                    </div>
                  </div>
                );
              })}
            </div>

            {/* Compact 8-Tool Strip */}
            <div
              id="mcp-tools"
              className="mt-10 rounded-3xl bg-[#111827] text-white p-6 sm:p-8 flex flex-col lg:flex-row lg:items-center justify-between gap-6 scroll-mt-24"
            >
              <div className="space-y-1.5 max-w-md">
                <div className="inline-flex items-center gap-2 text-[11px] font-bold uppercase tracking-widest text-[#FC8019]">
                  <Terminal className="w-3.5 h-3.5" />
                  Streamable HTTP · /mcp
                </div>
                <h3 className="text-xl font-extrabold" style={HEADING_FONT}>
                  8 Authenticated Commerce Tools
                </h3>
                <p className="text-xs sm:text-sm text-slate-400">
                  Every tool call runs under a verified user token with audit logging and safety
                  checks before touching your basket or placing an order.
                </p>
              </div>
              <div className="flex flex-wrap gap-2 lg:max-w-xl lg:justify-end">
                {MCP_TOOLS.map((tool) => (
                  <code
                    key={tool}
                    className="px-3 py-1.5 rounded-full bg-white/10 border border-white/15 text-xs font-semibold text-orange-200"
                  >
                    {tool}()
                  </code>
                ))}
              </div>
            </div>
          </div>
        </section>

        {/* Closing CTA Band */}
        <section className="max-w-7xl mx-auto px-5 sm:px-8 py-14 lg:py-16">
          <div className="rounded-[28px] bg-gradient-to-br from-[#fff3e6] via-[#fde8d3] to-[#fbd7b8] border border-[#f2d5b8] p-8 sm:p-12 flex flex-col md:flex-row md:items-center justify-between gap-6 shadow-[0_16px_40px_rgba(197,77,23,0.1)]">
            <div className="space-y-2 max-w-xl">
              <h2
                className="text-2xl sm:text-3xl font-extrabold text-[#111827] tracking-tight"
                style={HEADING_FONT}
              >
                Ready to experience guarded AI food ordering?
              </h2>
              <p className="text-sm text-[#5c4a3a]">
                Create your profile with custom diet, allergen, and budget rules—or jump straight in
                with the sandbox demo account.
              </p>
            </div>
            <div className="flex flex-wrap items-center gap-3 shrink-0">
              <button
                type="button"
                onClick={() => onGetStarted('signup')}
                className="px-6 py-3 rounded-full bg-[#FC8019] hover:bg-[#e56d0f] text-white text-sm font-bold inline-flex items-center gap-2 shadow-md shadow-[#FC8019]/25 transition cursor-pointer"
              >
                Start Ordering
                <ArrowRight className="w-4 h-4" />
              </button>
              <button
                type="button"
                onClick={onDemoLogin}
                disabled={demoLoading}
                className="px-6 py-3 rounded-full bg-white hover:bg-[#FFF8F1] text-[#111827] border border-[#e7cfb7] text-sm font-bold transition cursor-pointer disabled:opacity-60"
              >
                {demoLoading ? 'Launching...' : 'Try Demo Account'}
              </button>
            </div>
          </div>
        </section>
      </main>

      {/* Public Footer */}
      <footer className="border-t border-[#f0e2d3] bg-[#fffdf9]">
        <div className="max-w-7xl mx-auto px-5 sm:px-8 py-6 flex flex-col sm:flex-row items-center justify-between gap-4 text-xs text-[#64748B]">
          <div className="flex items-center gap-2">
            <span className="w-6 h-6 rounded-lg bg-[#FC8019] text-white flex items-center justify-center">
              <Sparkles className="w-3.5 h-3.5" />
            </span>
            <span className="font-extrabold text-[#111827]" style={HEADING_FONT}>
              twiggy<span className="text-[#FC8019]">genie</span>
            </span>
            <span className="hidden sm:inline">· Authenticated MCP Food Commerce</span>
          </div>
          <div className="flex items-center gap-4">
            <button
              type="button"
              onClick={() => onGetStarted('login')}
              className="font-semibold hover:text-[#111827] transition cursor-pointer"
            >
              Log In
            </button>
            <button
              type="button"
              onClick={() => onGetStarted('signup')}
              className="font-semibold text-[#FC8019] hover:text-[#e56d0f] transition cursor-pointer"
            >
              Sign Up
            </button>
          </div>
        </div>
      </footer>
    </div>
  );
};
