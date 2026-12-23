import { cuisinePhoto } from '../foodPhotography';
import React, { useEffect, useState } from 'react';
import { Sparkles, Zap, BadgeIndianRupee, Star, Clock, Plus, ShieldCheck, Search } from 'lucide-react';
import { intelligenceApi } from '../api';
import type { Cart, SmartMatchResponse } from '../types';

export const SmartMatchPanel: React.FC<{
  token: string;
  defaultBudget: number;
  onCartUpdated: (cart: Cart) => void;
}> = ({ token, defaultBudget, onCartUpdated }) => {
  const [mode, setMode] = useState<'balanced' | 'fastest' | 'best_value'>('balanced');
  const [budget, setBudget] = useState(defaultBudget);
  const [data, setData] = useState<SmartMatchResponse | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [query, setQuery] = useState('');
  const [adding, setAdding] = useState<string | null>(null);
  const [category, setCategory] = useState('All');

  const categories = ['All', ...Array.from(new Set(data?.recommendations.map((item) => item.cuisine) ?? []))];
  const visible = (data?.recommendations ?? [])
    .map((item, idx) => ({ item, idx }))
    .filter(
      ({ item }) =>
        (category === 'All' || item.cuisine === category) &&
        `${item.name} ${item.cuisine} ${item.restaurant_name}`.toLowerCase().includes(query.trim().toLowerCase())
    );

  useEffect(() => {
    let active = true;
    (async () => {
      setLoading(true);
      setError('');
      try {
        const res = await intelligenceApi.getRecommendations(token, mode, budget);
        if (active) setData(res);
      } catch (e) {
        if (active) setError((e as Error).message);
      } finally {
        if (active) setLoading(false);
      }
    })();
    return () => {
      active = false;
    };
  }, [token, mode, budget]);

  useEffect(() => {
    setCategory('All');
  }, [mode, budget]);

  const handleAdd = async (dishId: string) => {
    if (adding) return;
    setAdding(dishId);
    setError('');
    try {
      const updated = await intelligenceApi.addToCart(token, dishId, 1, false);
      onCartUpdated(updated);
    } catch (e) {
      const msg = (e as Error).message;
      if (msg.includes('another restaurant') && window.confirm('Replace your current basket with this restaurant?')) {
        try {
          const updated = await intelligenceApi.addToCart(token, dishId, 1, true);
          onCartUpdated(updated);
        } catch (retryError) {
          setError((retryError as Error).message);
        }
      } else {
        setError(msg);
      }
    } finally {
      setAdding(null);
    }
  };

  return (
    <div className="genie-discovery">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-2xl font-extrabold text-[#111827] tracking-tight" style={{ fontFamily: "'Plus Jakarta Sans', sans-serif" }}>
            Our <span className="text-[#FC8019]">Smart Match</span> Menu
          </h2>
          <p className="text-xs text-[#64748B] mt-0.5">
            Ranked deterministically over 3,000 dishes after hard safety filtering
          </p>
        </div>

        <div className="flex items-center gap-2.5 bg-[#FFF7ED] border border-[#FC8019]/25 rounded-full px-4 py-1.5 shadow-sm">
          <span className="text-xs font-semibold text-[#64748B]">Budget</span>
          <input
            type="range"
            min={100}
            max={1500}
            step={50}
            value={budget}
            onChange={(e) => setBudget(Number(e.target.value))}
            className="accent-[#FC8019] w-24 sm:w-28"
          />
          <span className="text-sm font-extrabold text-[#111827]">₹{budget}</span>
        </div>
      </div>

      {/* Mode Selector + Search */}
      <div className="flex flex-wrap items-center justify-between gap-2.5">
        <div className="flex flex-wrap gap-2">
          {[
            { id: 'balanced', label: 'Balanced', icon: Sparkles },
            { id: 'fastest', label: 'Fastest', icon: Zap },
            { id: 'best_value', label: 'Best Value', icon: BadgeIndianRupee },
          ].map((t) => {
            const Icon = t.icon;
            const active = mode === t.id;
            return (
              <button
                key={t.id}
                type="button"
                onClick={() => setMode(t.id as typeof mode)}
                className={`px-3.5 py-2 rounded-full text-xs font-bold flex items-center gap-1.5 border transition cursor-pointer ${
                  active
                    ? 'bg-[#FC8019] text-white border-[#FC8019] shadow-md shadow-[#FC8019]/20'
                    : 'bg-white text-[#64748B] border-[#e7d9cb] hover:border-[#FC8019]/60 hover:text-[#111827]'
                }`}
              >
                <Icon className="w-3.5 h-3.5" />
                {t.label}
              </button>
            );
          })}
        </div>

        <div className="relative flex-1 min-w-[200px] max-w-xs">
          <Search className="w-3.5 h-3.5 text-[#64748B] absolute left-3.5 top-1/2 -translate-y-1/2" />
          <input
            aria-label="Search recommended dishes"
            placeholder="Search dish, restaurant, cuisine..."
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            className="w-full pl-9 pr-4 py-2 rounded-full border border-[#e5d9cc] bg-white text-xs focus:outline-none focus:ring-2 focus:ring-[#FC8019]/40"
          />
        </div>
      </div>

      {/* Cuisine Category Chips */}
      <div className="genie-categories" aria-label="Filter by cuisine">
        {categories.map((value) => (
          <button key={value} type="button" aria-pressed={category === value} onClick={() => setCategory(value)}>
            {value}
          </button>
        ))}
      </div>

      {data && (
        <div className="flex flex-wrap gap-2 text-[11px]">
          <span className="px-3 py-1 rounded-full bg-stone-100 text-[#111827] font-semibold">
            {data.evaluated_count} dishes evaluated in {data.city}
          </span>
          <span className="px-3 py-1 rounded-full bg-[#16A34A]/10 text-[#16A34A] font-semibold inline-flex items-center gap-1">
            <ShieldCheck className="w-3.5 h-3.5" />
            {data.filtered_unsafe_count} unsafe blocked
          </span>
          <span className="px-3 py-1 rounded-full bg-amber-50 text-amber-800 font-semibold">
            {data.filtered_budget_count} over ₹{data.budget}
          </span>
        </div>
      )}

      {error && (
        <div className="text-xs bg-red-50 border border-red-200 text-red-700 rounded-xl p-2.5">{error}</div>
      )}

      {loading ? (
        <div className="genie-plate-grid" role="status" aria-label="Finding personalized meals">
          {Array.from({ length: 6 }, (_, i) => (
            <div key={i} className="genie-skeleton">
              <div />
              <span />
              <span />
            </div>
          ))}
        </div>
      ) : (
        <div className="genie-plate-grid">
          {data && visible.length === 0 && (
            <p className="genie-empty">No matching meals. Try adjusting your search or budget.</p>
          )}
          {visible.map(({ item, idx }) => {
            const photo = cuisinePhoto(item.name, item.cuisine, item.veg_type);
            return (
              <div key={item.dish_id} className="genie-plate-card group">
                {/* Circular AI Studio Food Plate with dashed burnt-orange ring */}
                <div className="genie-plate-wrap">
                  <div className="genie-plate-ring">
                    <img
                      loading="lazy"
                      src={photo.url}
                      alt={item.name}
                      className="w-full h-full object-cover rounded-full transition-transform duration-300 group-hover:scale-105"
                    />
                  </div>
                  <span className="genie-score-badge">
                    #{idx + 1} · {item.score_pct}/100
                  </span>
                </div>

                <div className="text-center space-y-1 flex-1 flex flex-col">
                  <div className="text-[11px] font-bold uppercase tracking-wider text-[#FC8019] truncate">
                    {item.cuisine}
                  </div>
                  <div className="text-sm font-extrabold text-[#111827] leading-snug line-clamp-2" style={{ fontFamily: "'Plus Jakarta Sans', sans-serif" }}>
                    {item.name}
                  </div>
                  <div className="text-[11px] text-[#64748B] truncate">{item.restaurant_name}</div>

                  <div className="flex items-center justify-center gap-2.5 text-[11px] text-[#64748B] pt-1">
                    <span className="inline-flex items-center gap-0.5 font-semibold text-amber-600">
                      <Star className="w-3 h-3 fill-amber-400 text-amber-400" />
                      {item.rating}
                    </span>
                    <span>·</span>
                    <span className="inline-flex items-center gap-0.5">
                      <Clock className="w-3 h-3" />
                      {item.eta_minutes}m
                    </span>
                  </div>
                </div>

                <div className="flex items-center justify-between gap-2 pt-2 border-t border-[#f0e2d3] mt-auto">
                  <span className="text-lg font-extrabold text-[#111827]" style={{ fontFamily: "'Plus Jakarta Sans', sans-serif" }}>
                    ₹{item.price}
                  </span>
                  <button
                    type="button"
                    disabled={adding === item.dish_id}
                    onClick={() => handleAdd(item.dish_id)}
                    className="px-3.5 py-2 rounded-full bg-[#FC8019] hover:bg-[#e56d0f] text-white text-xs font-bold inline-flex items-center gap-1 shadow-sm shadow-[#FC8019]/25 transition cursor-pointer disabled:opacity-50"
                  >
                    <Plus className="w-3.5 h-3.5" />
                    {adding === item.dish_id ? 'Adding...' : 'Add'}
                  </button>
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
};
