import React, { useEffect, useState } from 'react';
import { Sparkles, Clock, Star, ShieldCheck, Plus, UtensilsCrossed } from 'lucide-react';
import { intelligenceApi } from '../api';
import { cuisinePhoto } from '../foodPhotography';
import type { Cart } from '../types';

export const MealPlannerPanel: React.FC<{
  token: string;
  defaultBudget: number;
  onCartUpdated: (cart: Cart) => void;
}> = ({ token, defaultBudget, onCartUpdated }) => {
  const [budget, setBudget] = useState(Math.max(300, defaultBudget));
  const [maxEta, setMaxEta] = useState(45);
  const [plans, setPlans] = useState<Awaited<ReturnType<typeof intelligenceApi.getMealPlans>> | null>(null);
  const [memory, setMemory] = useState<Awaited<ReturnType<typeof intelligenceApi.getMemory>> | null>(null);
  const [loading, setLoading] = useState(false);
  const [addingId, setAddingId] = useState<string | null>(null);
  const [error, setError] = useState('');

  useEffect(() => {
    intelligenceApi.getMemory(token).then(setMemory).catch(() => {});
  }, [token]);

  useEffect(() => {
    let active = true;
    (async () => {
      setLoading(true);
      setError('');
      try {
        const res = await intelligenceApi.getMealPlans(token, budget, maxEta);
        if (active) setPlans(res);
      } catch (e) {
        if (active) setError((e as Error).message);
      } finally {
        if (active) setLoading(false);
      }
    })();
    return () => {
      active = false;
    };
  }, [token, budget, maxEta]);

  const handleAddCombo = async (comboId: string, items: Array<{ dish_id: string }>) => {
    if (addingId) return;
    setAddingId(comboId);
    setError('');
    const dishIds = items.map((i) => i.dish_id);
    try {
      const updated = await intelligenceApi.addComboToCart(token, dishIds, false);
      onCartUpdated(updated);
    } catch (e) {
      const msg = (e as Error).message;
      if (msg.includes('another restaurant') && window.confirm('Replace your current basket with this combo restaurant?')) {
        try {
          const updated = await intelligenceApi.addComboToCart(token, dishIds, true);
          onCartUpdated(updated);
        } catch (retryErr) {
          setError((retryErr as Error).message);
        }
      } else {
        setError(msg);
      }
    } finally {
      setAddingId(null);
    }
  };

  return (
    <div className="px-7 pb-8 space-y-4">
      {memory && (
        <div className="rounded-2xl bg-gradient-to-r from-[#fff8f1] to-[#fdebd9] border border-[#f2d5b8] px-4 py-3 flex flex-wrap items-center justify-between gap-2 text-xs">
          <div className="flex items-center gap-2 font-semibold text-[#111827]">
            <Sparkles className="w-4 h-4 text-[#FC8019]" />
            <span>{memory.context_tip}</span>
          </div>
          <div className="text-[#75675b] font-medium">
            {memory.order_count > 0
              ? `Avg spend ₹${memory.average_order_value} · Fav: ${memory.favorite_restaurants[0]?.name || '—'}`
              : `Budget profile: ₹${memory.average_order_value}`}
          </div>
        </div>
      )}

      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h3 className="text-xl font-extrabold text-[#111827] flex items-center gap-2" style={{ fontFamily: "'Plus Jakarta Sans', sans-serif" }}>
            <UtensilsCrossed className="w-5 h-5 text-[#FC8019]" />
            Genie <span className="text-[#FC8019]">Meal Planner</span>
          </h3>
          <p className="text-xs text-[#64748B]">
            Complete 2-dish meal combinations from one restaurant, verified safe &amp; within budget
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2 text-xs">
          <div className="flex items-center gap-2 bg-[#FFF7ED] border border-[#FC8019]/25 rounded-full px-3.5 py-1.5">
            <span className="text-[#64748B] font-semibold">Budget</span>
            <input
              type="range"
              min={200}
              max={1200}
              step={50}
              value={budget}
              onChange={(e) => setBudget(Number(e.target.value))}
              className="accent-[#FC8019] w-20"
            />
            <span className="font-extrabold text-[#111827]">₹{budget}</span>
          </div>
          <select
            value={maxEta}
            onChange={(e) => setMaxEta(Number(e.target.value))}
            className="px-3 py-1.5 rounded-full border border-[#e5d9cc] bg-white font-semibold text-[#111827]"
          >
            <option value={25}>≤ 25 min</option>
            <option value={35}>≤ 35 min</option>
            <option value={45}>≤ 45 min</option>
            <option value={60}>≤ 60 min</option>
          </select>
        </div>
      </div>

      {error && (
        <div className="text-xs bg-red-50 border border-red-200 text-red-700 rounded-xl p-2.5">{error}</div>
      )}

      {loading ? (
        <div className="text-xs text-[#64748B] py-6 text-center">Optimizing meal combinations within ₹{budget}...</div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          {plans?.combos.length === 0 && (
            <div className="col-span-full text-xs text-[#64748B] bg-[#fffaf5] border border-[#f0e2d3] rounded-2xl p-5 text-center">
              No 2-dish safe combos found under ₹{budget} within {maxEta} min. Try raising the budget or ETA.
            </div>
          )}
          {plans?.combos.map((c) => (
            <div
              key={c.combo_id}
              className="rounded-2xl bg-gradient-to-b from-[#fffaf5] to-white border border-[#f0e2d3] p-4 shadow-sm flex flex-col gap-3 hover:border-[#f4c49c] transition"
            >
              <div className="flex items-start justify-between gap-2">
                <div className="flex -space-x-5 shrink-0">
                  {c.items.map((it) => (
                    <img
                      key={it.dish_id}
                      src={cuisinePhoto(it.name, c.cuisine, it.veg_type).url}
                      alt={it.name}
                      className="w-16 h-16 rounded-full object-cover border-2 border-white shadow-md"
                    />
                  ))}
                </div>
                <span className="px-2.5 py-1 rounded-full bg-[#111827] text-white text-[10px] font-extrabold">
                  Score {c.score_100}/100
                </span>
              </div>

              <div>
                <div className="text-[11px] font-bold uppercase tracking-wider text-[#FC8019]">
                  {c.restaurant_name} · {c.cuisine}
                </div>
                <div className="text-sm font-extrabold text-[#111827] mt-0.5">
                  {c.items.map((i) => i.name).join(' + ')}
                </div>
              </div>

              <div className="flex items-center gap-3 text-[11px] text-[#64748B]">
                <span className="inline-flex items-center gap-0.5 font-semibold text-amber-600">
                  <Star className="w-3 h-3 fill-amber-400 text-amber-400" /> {c.avg_rating}
                </span>
                <span className="inline-flex items-center gap-0.5">
                  <Clock className="w-3 h-3" /> {c.eta_minutes}m
                </span>
                <span className="text-[#16A34A] font-semibold inline-flex items-center gap-0.5">
                  <ShieldCheck className="w-3 h-3" /> ₹{c.budget_remaining} left
                </span>
              </div>

              <div className="text-[11px] text-[#64748B] bg-stone-50 rounded-xl px-3 py-2">
                {c.why_chosen}
              </div>

              <div className="flex items-center justify-between pt-2 border-t border-[#f0e2d3] mt-auto">
                <span className="text-lg font-extrabold text-[#111827]">₹{c.total_price}</span>
                <button
                  type="button"
                  disabled={addingId === c.combo_id}
                  onClick={() => handleAddCombo(c.combo_id, c.items)}
                  className="px-4 py-2 rounded-full bg-[#FC8019] hover:bg-[#e56d0f] text-white text-xs font-bold inline-flex items-center gap-1 cursor-pointer disabled:opacity-50"
                >
                  <Plus className="w-3.5 h-3.5" />
                  {addingId === c.combo_id ? 'Adding...' : 'Add Combo'}
                </button>
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
};
