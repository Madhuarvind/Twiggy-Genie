import React, { useCallback, useEffect, useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  Clock,
  Plus,
  RefreshCw,
  Search,
  ShieldAlert,
  ShieldCheck,
  Sparkles,
  Star,
  X,
} from 'lucide-react';
import { intelligenceApi } from '../api';
import { cuisinePhoto } from '../foodPhotography';
import type { Cart } from '../types';

type CartRecoveryResponse = Awaited<ReturnType<typeof intelligenceApi.getCartRecovery>>;

interface CartRecoveryCardProps {
  token: string;
  blockedDishId?: string;
  defaultBudget: number;
  onCartUpdated: (cart: Cart) => void;
  onClose?: () => void;
}

const HEADING_FONT = { fontFamily: "'Plus Jakarta Sans', sans-serif" };

export const CartRecoveryCard: React.FC<CartRecoveryCardProps> = ({
  token,
  blockedDishId,
  defaultBudget,
  onCartUpdated,
  onClose,
}) => {
  const [dishId, setDishId] = useState(blockedDishId ?? '');
  const [maxBudgetInput, setMaxBudgetInput] = useState(
    defaultBudget > 0 ? String(defaultBudget) : ''
  );
  const [result, setResult] = useState<CartRecoveryResponse | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [addingId, setAddingId] = useState<string | null>(null);
  const [actionFeedback, setActionFeedback] = useState<{
    type: 'success' | 'error';
    message: string;
  } | null>(null);

  const runRecovery = useCallback(
    async (targetDishId: string, budgetStr: string) => {
      const cleanedId = targetDishId.trim();
      if (!cleanedId) {
        setError('Enter a dish ID to inspect guardrail blocks and safe swaps.');
        setResult(null);
        return;
      }

      const parsedBudget = budgetStr.trim() ? Number(budgetStr) : undefined;
      if (parsedBudget !== undefined && (!Number.isFinite(parsedBudget) || parsedBudget <= 0)) {
        setError('Max budget must be a positive number.');
        return;
      }

      setLoading(true);
      setError('');
      setActionFeedback(null);
      try {
        const res = await intelligenceApi.getCartRecovery(token, cleanedId, parsedBudget);
        setResult(res);
      } catch (e) {
        setResult(null);
        setError((e as Error).message || 'Could not fetch smart cart recovery options.');
      } finally {
        setLoading(false);
      }
    },
    [token]
  );

  useEffect(() => {
    if (blockedDishId && blockedDishId.trim()) {
      setDishId(blockedDishId);
      void runRecovery(blockedDishId, maxBudgetInput);
    }
    // Intentionally trigger automatically only when the passed blockedDishId changes.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [blockedDishId, runRecovery]);

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    void runRecovery(dishId, maxBudgetInput);
  };

  const handleAddAlternative = async (altDishId: string, altName: string, restaurantName: string) => {
    if (addingId) return;
    setAddingId(altDishId);
    setActionFeedback(null);

    try {
      const updated = await intelligenceApi.addToCart(token, altDishId, 1, false);
      onCartUpdated(updated);
      setActionFeedback({
        type: 'success',
        message: `Added safe swap "${altName}" from ${restaurantName} to your basket.`,
      });
    } catch (e) {
      const msg = (e as Error).message || 'Could not add alternative to basket.';
      if (/another restaurant/i.test(msg)) {
        const confirmed = window.confirm(
          `Your basket has items from another restaurant. Replace it with "${altName}" from ${restaurantName}?`
        );
        if (confirmed) {
          try {
            const replaced = await intelligenceApi.addToCart(token, altDishId, 1, true);
            onCartUpdated(replaced);
            setActionFeedback({
              type: 'success',
              message: `Basket updated with safe swap "${altName}" from ${restaurantName}.`,
            });
          } catch (retryErr) {
            setActionFeedback({
              type: 'error',
              message: (retryErr as Error).message || 'Could not replace basket.',
            });
          }
        }
      } else {
        setActionFeedback({ type: 'error', message: msg });
      }
    } finally {
      setAddingId(null);
    }
  };

  return (
    <div
      className="overflow-hidden rounded-3xl border border-[#f2d5b8] bg-[#FFF8F1] shadow-lg shadow-[#65401c]/10"
      style={HEADING_FONT}
    >
      {/* Header */}
      <div className="flex items-start justify-between gap-3 border-b border-[#f0e2d3] bg-gradient-to-r from-[#fff8f1] via-[#fdebd9] to-[#fbdcc0] px-5 py-4">
        <div className="min-w-0">
          <div className="inline-flex items-center gap-1.5 rounded-full border border-[#FC8019]/25 bg-white/85 px-2.5 py-0.5 text-[10px] font-extrabold uppercase tracking-wider text-[#FC8019]">
            <Sparkles className="h-3 w-3" />
            Smart Cart Recovery
          </div>
          <h3 className="mt-1.5 text-lg font-extrabold tracking-tight text-[#111827]">
            Safe Swap <span className="text-[#FC8019]">Rescue</span>
          </h3>
          <p className="mt-0.5 text-xs text-[#64748B]">
            Inspect why a dish was blocked and add ranked, diet- &amp; budget-verified alternatives.
          </p>
        </div>

        {onClose && (
          <button
            type="button"
            onClick={onClose}
            aria-label="Close smart cart recovery"
            className="flex h-8 w-8 shrink-0 cursor-pointer items-center justify-center rounded-full border border-[#e7d9cb] bg-white/90 text-[#64748B] transition hover:border-[#FC8019] hover:text-[#111827]"
          >
            <X className="h-4 w-4" />
          </button>
        )}
      </div>

      <div className="space-y-4 p-5">
        {/* Recovery Lookup Form */}
        <form onSubmit={handleSubmit} className="grid grid-cols-1 gap-2.5 sm:grid-cols-[1fr_140px_auto]">
          <div className="relative">
            <Search className="pointer-events-none absolute left-3.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-[#64748B]" />
            <input
              type="text"
              aria-label="Dish ID to check recovery"
              placeholder="Enter dish ID (e.g. blocked dish)"
              value={dishId}
              onChange={(e) => setDishId(e.target.value)}
              className="w-full rounded-xl border border-[#e5d9cc] bg-white py-2.5 pl-9 pr-3 text-xs font-medium text-[#111827] placeholder:text-[#94A3B8] focus:outline-none focus:ring-2 focus:ring-[#FC8019]/40"
            />
          </div>

          <div className="relative">
            <span className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-xs font-bold text-[#64748B]">
              ₹
            </span>
            <input
              type="number"
              min={1}
              step={10}
              aria-label="Max budget"
              placeholder="Max budget"
              value={maxBudgetInput}
              onChange={(e) => setMaxBudgetInput(e.target.value)}
              className="w-full rounded-xl border border-[#e5d9cc] bg-white py-2.5 pl-7 pr-3 text-xs font-semibold text-[#111827] placeholder:text-[#94A3B8] focus:outline-none focus:ring-2 focus:ring-[#FC8019]/40"
            />
          </div>

          <button
            type="submit"
            disabled={loading}
            className="inline-flex cursor-pointer items-center justify-center gap-1.5 rounded-xl bg-[#111827] px-4 py-2.5 text-xs font-bold text-white transition hover:bg-[#1f2937] disabled:cursor-not-allowed disabled:opacity-60"
          >
            <RefreshCw className={`h-3.5 w-3.5 ${loading ? 'animate-spin' : ''}`} />
            {loading ? 'Checking...' : 'Find Swaps'}
          </button>
        </form>

        {/* Lookup Error */}
        {error && (
          <div
            role="alert"
            className="flex items-start gap-2 rounded-xl border border-red-200 bg-red-50 px-3.5 py-2.5 text-xs font-medium text-red-700"
          >
            <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0" />
            <span>{error}</span>
          </div>
        )}

        {/* Action Feedback */}
        {actionFeedback && (
          <div
            role={actionFeedback.type === 'error' ? 'alert' : 'status'}
            className={`flex items-start gap-2 rounded-xl border px-3.5 py-2.5 text-xs font-medium ${
              actionFeedback.type === 'error'
                ? 'border-red-200 bg-red-50 text-red-700'
                : 'border-[#16A34A]/25 bg-[#16A34A]/10 text-[#15803D]'
            }`}
          >
            {actionFeedback.type === 'error' ? (
              <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0" />
            ) : (
              <CheckCircle2 className="mt-0.5 h-3.5 w-3.5 shrink-0" />
            )}
            <span>{actionFeedback.message}</span>
          </div>
        )}

        {/* Empty Prompt */}
        {!loading && !result && !error && (
          <div className="rounded-2xl border border-dashed border-[#e5cdb7] bg-white/70 px-4 py-8 text-center text-xs text-[#64748B]">
            <ShieldCheck className="mx-auto mb-2 h-6 w-6 text-[#16A34A]" />
            Enter any blocked or over-budget dish ID above to see guardrail reasons and safe swaps.
          </div>
        )}

        {/* Loading State */}
        {loading && (
          <div role="status" className="space-y-3 py-2">
            <div className="h-20 animate-pulse rounded-2xl bg-[#f3e6d8]" />
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <div className="h-44 animate-pulse rounded-2xl bg-[#f3e6d8]" />
              <div className="h-44 animate-pulse rounded-2xl bg-[#f3e6d8]" />
            </div>
          </div>
        )}

        {/* Recovery Results */}
        {!loading && result && (
          <div className="space-y-4">
            {/* Blocked Dish Summary */}
            <div className="rounded-2xl border border-red-200 bg-red-50/70 p-4">
              <div className="flex flex-wrap items-start justify-between gap-2">
                <div className="flex items-start gap-2.5">
                  <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-red-100 text-red-600">
                    <ShieldAlert className="h-4.5 w-4.5" />
                  </div>
                  <div>
                    <div className="text-[10px] font-extrabold uppercase tracking-wider text-red-600">
                      Blocked Dish
                    </div>
                    <div className="text-sm font-extrabold text-[#111827]">
                      {result.blocked_dish.name}
                    </div>
                    <div className="mt-0.5 flex flex-wrap items-center gap-2 text-[11px] text-[#64748B]">
                      <span className="font-mono text-[10px]">{result.blocked_dish.id}</span>
                      <span>·</span>
                      <span className="capitalize">{result.blocked_dish.veg_type}</span>
                    </div>
                  </div>
                </div>
                <span className="rounded-full bg-white px-2.5 py-1 text-xs font-extrabold text-red-700 shadow-sm">
                  ₹{result.blocked_dish.price}
                </span>
              </div>

              <div className="mt-3 flex flex-wrap gap-1.5">
                {result.blocked_reasons.length > 0 ? (
                  result.blocked_reasons.map((reason, idx) => (
                    <span
                      key={`${reason}-${idx}`}
                      className="inline-flex items-center gap-1 rounded-full border border-red-200 bg-white px-2.5 py-1 text-[11px] font-bold text-red-700"
                    >
                      <AlertTriangle className="h-3 w-3 shrink-0" />
                      {reason}
                    </span>
                  ))
                ) : (
                  <span className="inline-flex items-center gap-1 rounded-full border border-[#16A34A]/25 bg-white px-2.5 py-1 text-[11px] font-bold text-[#16A34A]">
                    <ShieldCheck className="h-3 w-3" />
                    No hard safety violations reported
                  </span>
                )}
              </div>
            </div>

            {/* Ranked Alternatives */}
            <div className="space-y-2.5">
              <div className="flex items-center justify-between">
                <h4 className="flex items-center gap-1.5 text-sm font-extrabold text-[#111827]">
                  <ShieldCheck className="h-4 w-4 text-[#16A34A]" />
                  Safe Alternatives
                </h4>
                <span className="rounded-full bg-[#16A34A]/10 px-2.5 py-0.5 text-[11px] font-bold text-[#16A34A]">
                  {result.alternatives.length} verified
                </span>
              </div>

              {result.alternatives.length === 0 ? (
                <div className="rounded-2xl border border-[#f0e2d3] bg-white px-4 py-6 text-center text-xs text-[#64748B]">
                  No safe, budget-filtered alternatives matched this dish. Try raising the max
                  budget and running recovery again.
                </div>
              ) : (
                <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                  {result.alternatives.map((alt, idx) => {
                    const photo = cuisinePhoto(alt.name, alt.cuisine, alt.veg_type);
                    const isAdding = addingId === alt.dish_id;

                    return (
                      <div
                        key={alt.dish_id}
                        className="group flex flex-col gap-3 rounded-2xl border border-[#f0e2d3] bg-white p-3.5 shadow-sm transition hover:border-[#f4c49c] hover:shadow-md"
                      >
                        <div className="flex items-start gap-3">
                          <div className="relative shrink-0">
                            <div className="h-16 w-16 rounded-full border-2 border-dashed border-[#FC8019]/50 bg-white p-0.5 shadow-sm">
                              <img
                                src={photo.url}
                                alt={alt.name}
                                loading="lazy"
                                className="h-full w-full rounded-full object-cover transition-transform duration-200 group-hover:scale-105"
                              />
                            </div>
                            <span className="absolute -left-1 -top-1 rounded-full bg-[#111827] px-1.5 py-0.5 text-[9px] font-extrabold text-white shadow">
                              #{idx + 1}
                            </span>
                          </div>

                          <div className="min-w-0 flex-1">
                            <div className="truncate text-[10px] font-bold uppercase tracking-wider text-[#FC8019]">
                              {alt.cuisine}
                            </div>
                            <div className="line-clamp-2 text-xs font-extrabold leading-snug text-[#111827]">
                              {alt.name}
                            </div>
                            <div className="truncate text-[11px] text-[#64748B]">
                              {alt.restaurant_name}
                            </div>

                            <div className="mt-1 flex flex-wrap items-center gap-2 text-[11px] text-[#64748B]">
                              <span className="inline-flex items-center gap-0.5 font-semibold text-amber-600">
                                <Star className="h-3 w-3 fill-amber-400 text-amber-400" />
                                {alt.rating}
                              </span>
                              <span>·</span>
                              <span className="inline-flex items-center gap-0.5">
                                <Clock className="h-3 w-3" />
                                {alt.eta_minutes}m
                              </span>
                            </div>
                          </div>
                        </div>

                        <div className="flex items-start gap-1.5 rounded-xl border border-[#16A34A]/20 bg-[#16A34A]/8 px-2.5 py-2 text-[11px] font-medium leading-snug text-[#15803D]">
                          <ShieldCheck className="mt-0.5 h-3.5 w-3.5 shrink-0 text-[#16A34A]" />
                          <span>{alt.why_safe}</span>
                        </div>

                        <div className="mt-auto flex items-center justify-between gap-2 border-t border-[#f0e2d3] pt-2.5">
                          <span className="text-base font-extrabold text-[#111827]">
                            ₹{alt.price}
                          </span>
                          <button
                            type="button"
                            disabled={isAdding || Boolean(addingId)}
                            onClick={() =>
                              handleAddAlternative(alt.dish_id, alt.name, alt.restaurant_name)
                            }
                            className="inline-flex cursor-pointer items-center gap-1 rounded-full bg-[#FC8019] px-3.5 py-1.5 text-[11px] font-bold text-white shadow-sm shadow-[#FC8019]/25 transition hover:bg-[#e56d0f] disabled:cursor-not-allowed disabled:opacity-55"
                          >
                            <Plus className="h-3.5 w-3.5" />
                            {isAdding ? 'Adding...' : 'Add Safe Alternative'}
                          </button>
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          </div>
        )}
      </div>
    </div>
  );
};
