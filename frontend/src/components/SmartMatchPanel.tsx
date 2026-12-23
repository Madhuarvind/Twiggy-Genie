import { cuisinePhoto, photoCreditsUrl } from '../foodPhotography';
import React, { useEffect, useState } from 'react';
import { Sparkles, Zap, BadgeIndianRupee, Star, Clock, Plus, ShieldCheck } from 'lucide-react';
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
  const [failedPhotos, setFailedPhotos] = useState<Record<string, boolean>>({});
  const [category, setCategory] = useState('All');
  const categories = ['All', ...Array.from(new Set(data?.recommendations.map(item => item.cuisine) ?? []))];
  const visible = (data?.recommendations ?? []).map((item, idx) => ({item, idx})).filter(({item}) => (category === 'All' || item.cuisine === category) && `${item.name} ${item.cuisine} ${item.restaurant_name}`.toLowerCase().includes(query.trim().toLowerCase()));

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
  useEffect(() => { setCategory('All'); }, [mode, budget]);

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
        try { const updated = await intelligenceApi.addToCart(token, dishId, 1, true); onCartUpdated(updated); } catch (retryError) { setError((retryError as Error).message); }
      } else {
        setError(msg);
      }
    } finally { setAdding(null); }
  };

  return (
    <div className="genie-discovery">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-lg font-extrabold text-[#111827]" style={{ fontFamily: "'Plus Jakarta Sans', sans-serif" }}>
            Explore your cravings
          </h2>
          <p className="text-xs text-[#64748B]">
            Personalized picks from Genie Smart Match
          </p>
        </div>

        <div className="flex items-center gap-2 bg-[#FFF7ED] border border-[#FC8019]/25 rounded-xl px-3 py-1.5">
          <span className="text-xs font-medium text-[#64748B]">Budget</span>
          <input
            type="range"
            min={100}
            max={1500}
            step={50}
            value={budget}
            onChange={(e) => setBudget(Number(e.target.value))}
            className="accent-[#FC8019] w-28"
          />
          <span className="text-sm font-bold text-[#111827]">₹{budget}</span>
        </div>
      </div>

      <div className="flex gap-2">
        {[
          { id: 'balanced', label: 'Balanced', icon: Sparkles },
          { id: 'fastest', label: 'Fastest Delivery', icon: Zap },
          { id: 'best_value', label: 'Best Value', icon: BadgeIndianRupee },
        ].map((t) => {
          const Icon = t.icon;
          const active = mode === t.id;
          return (
            <button
              key={t.id}
              type="button"
              onClick={() => setMode(t.id as typeof mode)}
              className={`px-3.5 py-2 rounded-xl text-xs font-semibold flex items-center gap-1.5 border transition cursor-pointer ${
                active
                  ? 'bg-[#FC8019] text-white border-[#FC8019] shadow-sm'
                  : 'bg-white text-[#64748B] border-stone-200 hover:border-[#FC8019]/50'
              }`}
            >
              <Icon className="w-3.5 h-3.5" />
              {t.label}
            </button>
          );
        })}
      </div>

      <div className="genie-search"><input aria-label="Search recommended dishes" placeholder="Search your recommended dishes..." value={query} onChange={e => setQuery(e.target.value)} /><span>Curated for you</span></div>
      <div className="genie-categories" aria-label="Filter by cuisine">{categories.map(value => <button key={value} type="button" aria-pressed={category===value} onClick={()=>setCategory(value)}>{value}</button>)}</div>
      {data && (
        <div className="flex flex-wrap gap-2 text-xs">
          <span className="px-2.5 py-1 rounded-full bg-stone-100 text-[#111827] font-medium">
            Evaluated {data.evaluated_count} dishes in {data.city}
          </span>
          <span className="px-2.5 py-1 rounded-full bg-[#16A34A]/10 text-[#16A34A] font-medium inline-flex items-center gap-1">
            <ShieldCheck className="w-3.5 h-3.5" />
            {data.filtered_unsafe_count} unsafe/allergen dishes blocked
          </span>
          <span className="px-2.5 py-1 rounded-full bg-amber-50 text-amber-800 font-medium">
            {data.filtered_budget_count} over ₹{data.budget}
          </span>
        </div>
      )}

      {error && (
        <div className="text-xs bg-red-50 border border-red-200 text-red-700 rounded-xl p-2.5">{error}</div>
      )}

      {loading ? (
        <div className="genie-food-grid" role="status" aria-label="Finding personalized meals">{Array.from({length:6},(_,i)=><div key={i} className="genie-skeleton"><div/><span/><span/></div>)}</div>
      ) : (
        <div className="genie-food-grid">
          {data && visible.length===0 && <p className="genie-empty">No matching meals. Try a different search or budget.</p>}
          {visible.map(({item, idx}) => (
            <div
              key={item.dish_id}
              className="genie-food-card"
            >
              {(() => { const photo = cuisinePhoto(item.name, item.cuisine); return photo && !failedPhotos[photo.id] ? <div className="genie-food-art"><img loading="lazy" src={photo.url} alt={`Illustrative ${item.name}`} onError={()=>setFailedPhotos(p=>({...p,[photo.id]:true}))}/></div> : <div className="genie-image-note">Menu item · {item.cuisine}</div>; })()}
              <div className="flex items-start justify-between gap-2">
                <div>
                  <div className="text-[11px] font-semibold text-[#FC8019]">
                    {item.cuisine} · {item.restaurant_name}
                  </div>
                  <div className="text-sm font-bold text-[#111827]">{item.name}</div>
                </div>
                <span className="px-2 py-1 rounded-lg bg-[#FFF7ED] border border-[#FC8019]/30 text-[#FC8019] text-xs font-extrabold">
                  #{idx + 1} · Score {item.score_pct}/100
                </span>
              </div>

              <div className="flex items-center gap-3 text-xs text-[#64748B]">
                <span className="genie-price">₹{item.price}</span>
                <span className="inline-flex items-center gap-1">
                  <Clock className="w-3 h-3" /> {item.eta_minutes} min
                </span>
                <span className="inline-flex items-center gap-1">
                  <Star className="w-3 h-3 text-amber-500 fill-amber-500" /> {item.rating}
                </span>
              </div>

              <details className="genie-evidence"><summary>Why this match? · {item.score_pct}/100</summary><p>{item.evidence.reason}</p></details>

              <button
                type="button"
                onClick={() => handleAdd(item.dish_id)}
                disabled={adding !== null}
                className="genie-add-button"
              >
                <Plus className="w-3.5 h-3.5" /> {adding === item.dish_id ? "Adding…" : "Add to Cart"}
              </button>
            </div>
          ))}
        </div>
      )}
      <footer className="genie-photo-footer">Dish photos are illustrative, not restaurant-specific. <a href={photoCreditsUrl} target="_blank" rel="noreferrer">Photography credits</a></footer>
    </div>
  );
};
