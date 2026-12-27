import React, { useState } from 'react';
import { Sparkles, ShieldCheck } from 'lucide-react';
import { api } from '../api';
import type { User } from '../types';

interface Props {
  onSuccess: (token: string, user: User) => void;
  initialMode?: 'login' | 'signup';
}

const CITIES = ['Bengaluru', 'Mumbai', 'Delhi', 'Hyderabad', 'Chennai', 'Pune'];
const ALLERGENS = ['peanut', 'tree_nut', 'dairy', 'gluten', 'soy', 'egg', 'shellfish'];

export const AuthScreen: React.FC<Props> = ({ onSuccess, initialMode = 'login' }) => {
  const [mode, setMode] = useState<'login' | 'signup'>(initialMode);
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [name, setName] = useState('');
  const [city, setCity] = useState('Bengaluru');
  const [address, setAddress] = useState('Indiranagar, Bengaluru');
  const [diet, setDiet] = useState<'veg' | 'jain' | 'eggetarian' | 'nonveg'>('veg');
  const [allergens, setAllergens] = useState<string[]>([]);
  const [budget, setBudget] = useState(500);
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(false);

  const handleDemoLogin = async () => {
    setError('');
    setLoading(true);
    try {
      const res = await api.login('demo@twiggy.in', 'twiggy123');
      onSuccess(res.token, res.user);
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setLoading(false);
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    setLoading(true);
    try {
      if (mode === 'login') {
        const res = await api.login(email, password);
        onSuccess(res.token, res.user);
      } else {
        const res = await api.signup({
          email,
          password,
          name: name || 'Twiggy User',
          city,
          address,
          diet,
          allergens,
          default_budget: budget,
        });
        onSuccess(res.token, res.user);
      }
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setLoading(false);
    }
  };

  const toggleAllergen = (a: string) => {
    setAllergens((prev) => (prev.includes(a) ? prev.filter((x) => x !== a) : [...prev, a]));
  };

  return (
    <div className="genie-auth">
      <section className="genie-auth-story">
        <span className="genie-eyebrow">TWIGGY GENIE · AI FOOD CONCIERGE</span>
        <h1 style={{ fontFamily: "'Plus Jakarta Sans', sans-serif" }}>
          Cravings understood.<br />
          <em>Choices perfected.</em>
        </h1>
        <p>Discover studio-curated Indian dishes, order by chat or voice in 4 languages, and stay protected with deterministic diet &amp; allergen guardrails over MCP.</p>
        <div className="genie-auth-tags">
          <span>Smart Match Optimizer</span>
          <span>Safety Shield</span>
          <span>Authenticated MCP</span>
        </div>
        <div className="mt-8 relative inline-flex items-center">
          <div className="w-56 h-56 sm:w-64 sm:h-64 rounded-full p-2 border-2 border-dashed border-[#FC8019]/50 bg-white shadow-xl">
            <img src="/food/ai/hero-thali.webp" alt="Royal Indian Thali" className="w-full h-full object-cover rounded-full" />
          </div>
          <div className="w-28 h-28 sm:w-32 sm:h-32 rounded-full p-1.5 border-2 border-white bg-white shadow-lg -ml-14 mt-28">
            <img src="/food/ai/samosa-chaat.webp" alt="Crispy Samosas" className="w-full h-full object-cover rounded-full" />
          </div>
          <div className="absolute -top-2 right-0 bg-white/95 backdrop-blur rounded-2xl px-3 py-2 shadow-lg border border-stone-100 text-xs">
            <div className="font-extrabold text-[#111827]">★ 4.9 · 3,000+ Dishes</div>
            <div className="text-[10px] text-[#64748B]">120 restaurants · 6 cities</div>
          </div>
        </div>
      </section>
      <div className="genie-auth-form space-y-5">
        <div className="flex items-center gap-3">
          <div className="w-11 h-11 rounded-xl bg-orange-500 text-white flex items-center justify-center shadow-sm">
            <Sparkles className="w-6 h-6" />
          </div>
          <div>
            <h1 className="text-xl font-bold text-stone-900">Twiggy Genie</h1>
            <p className="text-xs text-stone-500">Order food with AI, guarded over MCP</p>
          </div>
        </div>

        <button
          type="button"
          onClick={handleDemoLogin}
          disabled={loading}
          className="w-full py-2.5 px-4 rounded-xl bg-orange-50 hover:bg-orange-100 text-orange-700 font-medium text-sm border border-orange-200 transition flex items-center justify-center gap-2 cursor-pointer"
        >
          <ShieldCheck className="w-4 h-4" />
          Quick Demo Login (Bengaluru · Veg · No Peanuts)
        </button>

        <div className="flex rounded-lg bg-stone-100 p-1 text-sm font-medium">
          <button
            type="button"
            onClick={() => setMode('login')}
            className={`flex-1 py-1.5 rounded-md transition cursor-pointer ${
              mode === 'login' ? 'bg-white shadow text-stone-900' : 'text-stone-500'
            }`}
          >
            Log In
          </button>
          <button
            type="button"
            onClick={() => setMode('signup')}
            className={`flex-1 py-1.5 rounded-md transition cursor-pointer ${
              mode === 'signup' ? 'bg-white shadow text-stone-900' : 'text-stone-500'
            }`}
          >
            Sign Up
          </button>
        </div>

        {error && (
          <div className="text-xs bg-red-50 border border-red-200 text-red-700 rounded-lg p-2.5">{error}</div>
        )}

        <form onSubmit={handleSubmit} className="space-y-3 text-sm">
          {mode === 'signup' && (
            <div>
              <label className="block text-xs font-medium text-stone-600 mb-1">Full Name</label>
              <input
                type="text"
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder="Aarav Sharma"
                className="w-full px-3 py-2 rounded-lg border border-stone-300 focus:outline-none focus:ring-2 focus:ring-orange-400"
              />
            </div>
          )}
          <div>
            <label className="block text-xs font-medium text-stone-600 mb-1">Email</label>
            <input
              type="email"
              required
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              placeholder="you@example.com"
              className="w-full px-3 py-2 rounded-lg border border-stone-300 focus:outline-none focus:ring-2 focus:ring-orange-400"
            />
          </div>
          <div>
            <label className="block text-xs font-medium text-stone-600 mb-1">Password</label>
            <input
              type="password"
              required
              minLength={6}
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              placeholder="••••••"
              className="w-full px-3 py-2 rounded-lg border border-stone-300 focus:outline-none focus:ring-2 focus:ring-orange-400"
            />
          </div>

          {mode === 'signup' && (
            <>
              <div className="grid grid-cols-2 gap-2">
                <div>
                  <label className="block text-xs font-medium text-stone-600 mb-1">City</label>
                  <select
                    value={city}
                    onChange={(e) => setCity(e.target.value)}
                    className="w-full px-2.5 py-2 rounded-lg border border-stone-300 bg-white"
                  >
                    {CITIES.map((c) => (
                      <option key={c} value={c}>{c}</option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-medium text-stone-600 mb-1">Diet</label>
                  <select
                    value={diet}
                    onChange={(e) => setDiet(e.target.value as typeof diet)}
                    className="w-full px-2.5 py-2 rounded-lg border border-stone-300 bg-white"
                  >
                    <option value="veg">Veg</option>
                    <option value="jain">Jain</option>
                    <option value="eggetarian">Eggetarian</option>
                    <option value="nonveg">Non-Veg</option>
                  </select>
                </div>
              </div>
              <div>
                <label className="block text-xs font-medium text-stone-600 mb-1">Delivery Address</label>
                <input
                  type="text"
                  value={address}
                  onChange={(e) => setAddress(e.target.value)}
                  className="w-full px-3 py-2 rounded-lg border border-stone-300"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-stone-600 mb-1">Default Budget (₹)</label>
                <input
                  type="number"
                  min={50}
                  value={budget}
                  onChange={(e) => setBudget(Number(e.target.value))}
                  className="w-full px-3 py-2 rounded-lg border border-stone-300"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-stone-600 mb-1">Allergens</label>
                <div className="flex flex-wrap gap-1.5">
                  {ALLERGENS.map((a) => (
                    <button
                      key={a}
                      type="button"
                      onClick={() => toggleAllergen(a)}
                      className={`px-2 py-1 rounded-full text-xs border cursor-pointer ${
                        allergens.includes(a)
                          ? 'bg-red-100 border-red-300 text-red-800 font-medium'
                          : 'bg-stone-50 border-stone-200 text-stone-600'
                      }`}
                    >
                      {a}
                    </button>
                  ))}
                </div>
              </div>
            </>
          )}

          <button
            type="submit"
            disabled={loading}
            className="w-full py-2.5 rounded-xl bg-orange-500 hover:bg-orange-600 text-white font-semibold transition cursor-pointer disabled:opacity-50"
          >
            {loading ? 'Please wait...' : mode === 'login' ? 'Log In' : 'Create Account'}
          </button>
        </form>
      </div>
    </div>
  );
};
