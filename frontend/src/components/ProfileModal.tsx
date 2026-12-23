import React, { useState } from 'react';
import { X, Copy, Check } from 'lucide-react';
import { api } from '../api';
import type { User } from '../types';

const CITIES = ['Bengaluru', 'Mumbai', 'Delhi', 'Hyderabad', 'Chennai', 'Pune'];
const ALLERGENS = ['peanut', 'tree_nut', 'dairy', 'gluten', 'soy', 'egg', 'shellfish'];

export const ProfileModal: React.FC<{
  user: User;
  token: string;
  onClose: () => void;
  onUpdated: (user: User) => void;
}> = ({ user, token, onClose, onUpdated }) => {
  const [name, setName] = useState(user.name);
  const [city, setCity] = useState(user.city);
  const [address, setAddress] = useState(user.address);
  const [diet, setDiet] = useState(user.diet);
  const [allergens, setAllergens] = useState<string[]>(user.allergens);
  const [budget, setBudget] = useState(user.default_budget);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const [copied, setCopied] = useState(false);

  const toggleAllergen = (a: string) => {
    setAllergens((prev) => (prev.includes(a) ? prev.filter((x) => x !== a) : [...prev, a]));
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    setError("");
    try {
      const res = await api.updateProfile(token, {
        name,
        city,
        address,
        diet,
        allergens,
        default_budget: budget,
      });
      onUpdated(res.user);
      onClose();
    } catch(e) { setError((e as Error).message); } finally {
      setSaving(false);
    }
  };

  const mcpUrl = `${window.location.origin}/mcp`;

  const copyToken = () => {
    navigator.clipboard.writeText(token);
    setCopied(true);
    setTimeout(() => setCopied(false), 1800);
  };

  return (
    <div className="genie-modal-backdrop">
      <div role="dialog" aria-modal="true" aria-labelledby="profile-title" className="genie-modal space-y-4">
        <div className="flex items-center justify-between">
          <h2 id="profile-title">Your preferences</h2>
          <button type="button" onClick={onClose} className="p-1 rounded-lg hover:bg-stone-100 cursor-pointer">
            <X className="w-5 h-5" />
          </button>
        </div>

        {error && <p role="alert" className="text-red-700 text-sm">{error}</p>}
        <form onSubmit={handleSave} className="space-y-3 text-sm">
          <div>
            <label className="block text-xs font-medium text-stone-600 mb-1">Name</label>
            <input
              type="text"
              value={name}
              onChange={(e) => setName(e.target.value)}
              className="w-full px-3 py-2 rounded-lg border border-stone-300"
            />
          </div>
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
                onChange={(e) => setDiet(e.target.value as User['diet'])}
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

          <div className="rounded-xl bg-stone-50 border border-stone-200 p-3 space-y-1.5">
            <div className="text-xs font-semibold text-stone-700">External MCP Client Connection</div>
            <div className="text-[11px] font-mono text-stone-600 break-all">Endpoint: {mcpUrl}</div>
            <button
              type="button"
              onClick={copyToken}
              className="inline-flex items-center gap-1.5 text-xs font-medium text-orange-600 hover:underline cursor-pointer"
            >
              {copied ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}
              {copied ? 'Copied Bearer Token' : 'Copy Bearer Token'}
            </button>
          </div>

          <div className="flex justify-end gap-2 pt-2">
            <button type="button" onClick={onClose} className="px-4 py-2 rounded-lg border border-stone-300 text-stone-700 cursor-pointer">
              Cancel
            </button>
            <button
              type="submit"
              disabled={saving}
              className="px-4 py-2 rounded-lg bg-orange-500 text-white font-semibold hover:bg-orange-600 cursor-pointer disabled:opacity-50"
            >
              {saving ? 'Saving...' : 'Save Profile'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};
