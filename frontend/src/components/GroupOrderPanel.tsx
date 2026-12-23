import React, { useState } from 'react';
import { Users, Plus, Share2, Check } from 'lucide-react';
import { api, intelligenceApi } from '../api';
import type { GroupOrderSession } from '../types';

export const GroupOrderPanel: React.FC<{ token: string; city: string }> = ({ token, city }) => {
  const [session, setSession] = useState<GroupOrderSession | null>(null);
  const [restaurantId, setRestaurantId] = useState('R001');
  const [joinCode, setJoinCode] = useState('');
  const [memberName, setMemberName] = useState('Priya');
  const [memberDiet, setMemberDiet] = useState('veg');
  const [memberAllergen, setMemberAllergen] = useState('');
  const [dishId, setDishId] = useState('D0001');
  const [dishes, setDishes] = useState<Array<{ id: string; name: string; price: number }>>([]);
  const [error, setError] = useState('');
  const [copied, setCopied] = useState(false);

  const loadMenuForRest = async (rid: string) => {
    try {
      const m = await api.getMenu(token, rid);
      const list = (m.dishes as Array<{ id: string; name: string; price: number }>) || [];
      setDishes(list);
      if (list.length > 0) setDishId(list[0].id);
    } catch {
      setDishes([]);
    }
  };

  const handleCreate = async () => {
    setError('');
    try {
      const s = await intelligenceApi.createGroupOrder(token, restaurantId);
      setSession(s);
      await loadMenuForRest(s.restaurant_id);
    } catch (e) {
      setError((e as Error).message);
    }
  };

  const handleJoin = async () => {
    setError('');
    try {
      const s = await intelligenceApi.getGroupOrder(token, joinCode);
      setSession(s);
      await loadMenuForRest(s.restaurant_id);
    } catch (e) {
      setError((e as Error).message);
    }
  };

  const handleAddItem = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!session) return;
    setError('');
    try {
      const updated = await intelligenceApi.addGroupItem(token, session.code, {
        member_name: memberName,
        member_diet: memberDiet,
        member_allergens: memberAllergen ? [memberAllergen] : [],
        dish_id: dishId,
        quantity: 1,
      });
      setSession(updated);
    } catch (e) {
      setError((e as Error).message);
    }
  };

  return (
    <div className="h-full overflow-y-auto p-5 space-y-4 bg-white">
      <div>
        <h2 className="text-lg font-extrabold text-[#111827] flex items-center gap-2" style={{ fontFamily: "'Plus Jakarta Sans', sans-serif" }}>
          <Users className="w-5 h-5 text-[#FC8019]" />
          Collaborative Group Ordering
        </h2>
        <p className="text-xs text-[#64748B]">
          Create a shared group session in {city}. Each friend sets their own diet & allergen guardrails and sees their split bill.
        </p>
      </div>

      {error && (
        <div className="text-xs bg-red-50 border border-red-200 text-red-700 rounded-xl p-2.5">{error}</div>
      )}

      {!session ? (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          <div className="rounded-2xl border border-stone-200 p-4 space-y-3">
            <div className="text-sm font-bold text-[#111827]">Start a Group Order</div>
            <div>
              <label className="block text-xs text-[#64748B] mb-1">Restaurant ID (e.g., R001)</label>
              <input
                type="text"
                value={restaurantId}
                onChange={(e) => setRestaurantId(e.target.value)}
                className="w-full px-3 py-2 rounded-xl border border-stone-300 text-sm"
              />
            </div>
            <button
              type="button"
              onClick={handleCreate}
              className="w-full py-2 rounded-xl bg-[#FC8019] text-white text-xs font-bold cursor-pointer"
            >
              Create Shared Group Link
            </button>
          </div>

          <div className="rounded-2xl border border-stone-200 p-4 space-y-3">
            <div className="text-sm font-bold text-[#111827]">Join by Group Code</div>
            <div>
              <label className="block text-xs text-[#64748B] mb-1">Code (e.g., GRP-A1B2C3)</label>
              <input
                type="text"
                value={joinCode}
                onChange={(e) => setJoinCode(e.target.value)}
                placeholder="GRP-XXXXXX"
                className="w-full px-3 py-2 rounded-xl border border-stone-300 text-sm"
              />
            </div>
            <button
              type="button"
              onClick={handleJoin}
              className="w-full py-2 rounded-xl bg-[#111827] text-white text-xs font-bold cursor-pointer"
            >
              Join Group Order
            </button>
          </div>
        </div>
      ) : (
        <div className="space-y-4">
          <div className="rounded-2xl bg-[#FFF7ED] border border-[#FC8019]/30 p-3.5 flex flex-wrap items-center justify-between gap-2">
            <div>
              <div className="text-xs font-mono font-bold text-[#FC8019]">Code: {session.code}</div>
              <div className="text-sm font-bold text-[#111827]">{session.restaurant_name} ({session.city})</div>
            </div>
            <button
              type="button"
              onClick={() => {
                navigator.clipboard.writeText(session.code);
                setCopied(true);
                setTimeout(() => setCopied(false), 1500);
              }}
              className="px-3 py-1.5 rounded-xl bg-white border border-stone-200 text-xs font-semibold flex items-center gap-1.5 cursor-pointer"
            >
              {copied ? <Check className="w-3.5 h-3.5 text-[#16A34A]" /> : <Share2 className="w-3.5 h-3.5" />}
              {copied ? 'Copied Code' : 'Share Code'}
            </button>
          </div>

          <form onSubmit={handleAddItem} className="rounded-2xl border border-stone-200 p-4 grid grid-cols-1 sm:grid-cols-5 gap-2.5 items-end text-xs">
            <div>
              <label className="block text-[#64748B] mb-1">Member Name</label>
              <input
                type="text"
                value={memberName}
                onChange={(e) => setMemberName(e.target.value)}
                className="w-full px-2.5 py-2 rounded-lg border border-stone-300"
              />
            </div>
            <div>
              <label className="block text-[#64748B] mb-1">Diet</label>
              <select
                value={memberDiet}
                onChange={(e) => setMemberDiet(e.target.value)}
                className="w-full px-2.5 py-2 rounded-lg border border-stone-300 bg-white"
              >
                <option value="veg">Veg</option>
                <option value="jain">Jain</option>
                <option value="eggetarian">Eggetarian</option>
                <option value="nonveg">Non-Veg</option>
              </select>
            </div>
            <div>
              <label className="block text-[#64748B] mb-1">Allergen</label>
              <input
                type="text"
                value={memberAllergen}
                onChange={(e) => setMemberAllergen(e.target.value)}
                placeholder="e.g. peanut"
                className="w-full px-2.5 py-2 rounded-lg border border-stone-300"
              />
            </div>
            <div>
              <label className="block text-[#64748B] mb-1">Dish</label>
              <select
                value={dishId}
                onChange={(e) => setDishId(e.target.value)}
                className="w-full px-2.5 py-2 rounded-lg border border-stone-300 bg-white"
              >
                {dishes.map((d) => (
                  <option key={d.id} value={d.id}>
                    {d.name} (₹{d.price})
                  </option>
                ))}
              </select>
            </div>
            <button
              type="submit"
              className="py-2 px-3 rounded-lg bg-[#FC8019] text-white font-bold flex items-center justify-center gap-1 cursor-pointer"
            >
              <Plus className="w-3.5 h-3.5" /> Add
            </button>
          </form>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
            <div className="rounded-2xl border border-stone-200 p-3.5 space-y-2">
              <div className="text-xs font-bold text-[#111827]">Group Items ({session.items.length})</div>
              {session.items.length === 0 ? (
                <div className="text-xs text-[#64748B]">No items added yet.</div>
              ) : (
                session.items.map((it) => (
                  <div key={it.id} className="flex justify-between text-xs border-b border-stone-100 pb-1.5">
                    <div>
                      <span className="font-semibold text-[#111827]">{it.dish_name}</span>
                      <span className="text-[#64748B]"> · {it.member_name} ({it.member_diet})</span>
                    </div>
                    <span className="font-semibold">₹{it.line_total}</span>
                  </div>
                ))
              )}
            </div>

            <div className="rounded-2xl border border-stone-200 p-3.5 space-y-2">
              <div className="flex justify-between text-xs font-bold text-[#111827]">
                <span>Individual Bill Split</span>
                <span>Total: ₹{session.total_amount}</span>
              </div>
              {session.member_splits.map((s) => (
                <div key={s.member_name} className="flex justify-between text-xs">
                  <span className="text-[#64748B]">{s.member_name}</span>
                  <span className="font-bold text-[#111827]">₹{s.amount}</span>
                </div>
              ))}
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
