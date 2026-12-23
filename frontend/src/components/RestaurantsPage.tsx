import React, { useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  ArrowLeft,
  Check,
  Clock,
  Flame,
  Plus,
  RotateCcw,
  Search,
  ShieldCheck,
  Star,
  Store,
  UtensilsCrossed,
} from 'lucide-react';
import { api, intelligenceApi } from '../api';
import { cuisinePhoto } from '../foodPhotography';
import type { Cart } from '../types';

interface RestaurantsPageProps {
  token: string;
  city: string;
  onCartUpdated: (cart: Cart) => void;
}

interface SampleDish {
  id: string;
  name: string;
  price: number;
  spice_level: number;
  eta_minutes: number;
}

interface RestaurantSummary {
  id: string;
  name: string;
  city: string;
  cuisine: string;
  rating: number;
  is_open: boolean;
  open_hours: string;
  price_band: number;
  estimated_eta_minutes: number;
  min_safe_dish_price: number;
  safe_dish_count: number;
  sample_dishes: SampleDish[];
}

interface RestaurantDetail {
  id: string;
  name: string;
  city: string;
  cuisine: string;
  rating: number;
  is_open: boolean;
  open_hours: string;
}

interface MenuDish {
  id: string;
  restaurant_id: string;
  name: string;
  veg_type: string;
  jain_friendly: boolean;
  spice_level: number;
  allergens: string[];
  price: number;
  prep_minutes: number;
  eta_minutes: number;
  rating: number;
}

interface SafetyProfile {
  diet: string;
  excluded_allergens: string[];
}

const DEFAULT_CUISINES = [
  'Biryani',
  'Chinese',
  'Desserts',
  'Healthy',
  'North Indian',
  'Seafood',
  'South Indian',
  'Street Food',
];

const HEADING_FONT = { fontFamily: "'Plus Jakarta Sans', sans-serif" };

function toRestaurantSummary(raw: Record<string, unknown>): RestaurantSummary {
  const sampleRaw = Array.isArray(raw.sample_dishes) ? raw.sample_dishes : [];
  return {
    id: String(raw.id ?? ''),
    name: String(raw.name ?? ''),
    city: String(raw.city ?? ''),
    cuisine: String(raw.cuisine ?? ''),
    rating: Number(raw.rating ?? 0),
    is_open: Boolean(raw.is_open),
    open_hours: String(raw.open_hours ?? ''),
    price_band: Number(raw.price_band ?? 2),
    estimated_eta_minutes: Number(raw.estimated_eta_minutes ?? 0),
    min_safe_dish_price: Number(raw.min_safe_dish_price ?? 0),
    safe_dish_count: Number(raw.safe_dish_count ?? 0),
    sample_dishes: sampleRaw.map((item) => {
      const d = (item ?? {}) as Record<string, unknown>;
      return {
        id: String(d.id ?? ''),
        name: String(d.name ?? ''),
        price: Number(d.price ?? 0),
        spice_level: Number(d.spice_level ?? 0),
        eta_minutes: Number(d.eta_minutes ?? 0),
      };
    }),
  };
}

function toRestaurantDetail(raw: Record<string, unknown>): RestaurantDetail {
  return {
    id: String(raw.id ?? ''),
    name: String(raw.name ?? ''),
    city: String(raw.city ?? ''),
    cuisine: String(raw.cuisine ?? ''),
    rating: Number(raw.rating ?? 0),
    is_open: Boolean(raw.is_open),
    open_hours: String(raw.open_hours ?? ''),
  };
}

function toMenuDish(raw: Record<string, unknown>): MenuDish {
  const allergensRaw = Array.isArray(raw.allergens) ? raw.allergens : [];
  return {
    id: String(raw.id ?? ''),
    restaurant_id: String(raw.restaurant_id ?? ''),
    name: String(raw.name ?? ''),
    veg_type: String(raw.veg_type ?? 'veg'),
    jain_friendly: Boolean(raw.jain_friendly),
    spice_level: Number(raw.spice_level ?? 0),
    allergens: allergensRaw.map((a) => String(a)),
    price: Number(raw.price ?? 0),
    prep_minutes: Number(raw.prep_minutes ?? 0),
    eta_minutes: Number(raw.eta_minutes ?? 0),
    rating: Number(raw.rating ?? 0),
  };
}

function formatAllergen(value: string): string {
  return value.replace(/_/g, ' ').replace(/\b\w/g, (ch) => ch.toUpperCase());
}

function spiceMeta(level: number): { label: string; flames: number; color: string } {
  if (level <= 0) return { label: 'No Spice', flames: 0, color: 'text-[#64748B]' };
  if (level === 1) return { label: 'Mild', flames: 1, color: 'text-emerald-600' };
  if (level === 2) return { label: 'Medium', flames: 2, color: 'text-amber-600' };
  if (level === 3) return { label: 'Warm', flames: 3, color: 'text-[#FC8019]' };
  if (level === 4) return { label: 'Spicy', flames: 4, color: 'text-orange-600' };
  return { label: 'Extra Spicy', flames: 5, color: 'text-red-600' };
}

function vegBadgeStyle(vegType: string): {
  label: string;
  dot: string;
  border: string;
  pillBg: string;
  pillText: string;
} {
  if (vegType === 'nonveg') {
    return {
      label: 'Non-Veg',
      dot: 'bg-red-600',
      border: 'border-red-600',
      pillBg: 'bg-red-50',
      pillText: 'text-red-700',
    };
  }
  if (vegType === 'egg' || vegType === 'eggetarian') {
    return {
      label: 'Egg',
      dot: 'bg-amber-500',
      border: 'border-amber-500',
      pillBg: 'bg-amber-50',
      pillText: 'text-amber-800',
    };
  }
  return {
    label: 'Veg',
    dot: 'bg-[#16A34A]',
    border: 'border-[#16A34A]',
    pillBg: 'bg-[#16A34A]/10',
    pillText: 'text-[#16A34A]',
  };
}

export const RestaurantsPage: React.FC<RestaurantsPageProps> = ({
  token,
  city,
  onCartUpdated,
}) => {
  // Filter state
  const [query, setQuery] = useState('');
  const [cuisine, setCuisine] = useState('');
  const [maxPrice, setMaxPrice] = useState('');
  const [minRating, setMinRating] = useState('');
  const [openOnly, setOpenOnly] = useState(true);

  // List state
  const [restaurants, setRestaurants] = useState<RestaurantSummary[]>([]);
  const [appliedDiet, setAppliedDiet] = useState<string>('');
  const [knownCuisines, setKnownCuisines] = useState<string[]>(DEFAULT_CUISINES);
  const [loadingList, setLoadingList] = useState(false);
  const [listError, setListError] = useState('');

  // Menu detail state
  const [selectedRestaurantId, setSelectedRestaurantId] = useState<string | null>(null);
  const [menuRestaurant, setMenuRestaurant] = useState<RestaurantDetail | null>(null);
  const [menuDishes, setMenuDishes] = useState<MenuDish[]>([]);
  const [safetyProfile, setSafetyProfile] = useState<SafetyProfile | null>(null);
  const [menuQuery, setMenuQuery] = useState('');
  const [loadingMenu, setLoadingMenu] = useState(false);
  const [menuError, setMenuError] = useState('');

  // Cart add state
  const [addingDishId, setAddingDishId] = useState<string | null>(null);
  const [addedDishId, setAddedDishId] = useState<string | null>(null);

  // Fetch restaurants whenever filters or city change
  useEffect(() => {
    let active = true;
    const timer = window.setTimeout(async () => {
      setLoadingList(true);
      setListError('');
      try {
        const params: Record<string, string> = {
          city,
          open_only: String(openOnly),
          limit: '30',
        };
        if (query.trim()) params.query = query.trim();
        if (cuisine) params.cuisine = cuisine;
        if (maxPrice) params.max_price = maxPrice;
        if (minRating) params.min_rating = minRating;

        const res = await api.searchRestaurants(token, params);
        if (!active) return;

        const parsed = (res.restaurants ?? []).map(toRestaurantSummary);
        setRestaurants(parsed);

        const safety = (res as Record<string, unknown>).applied_safety_filters as
          | { diet?: string }
          | undefined;
        if (safety?.diet) {
          setAppliedDiet(safety.diet);
        }

        if (parsed.length > 0) {
          setKnownCuisines((prev) => {
            const merged = new Set([...prev, ...parsed.map((r) => r.cuisine).filter(Boolean)]);
            return Array.from(merged).sort();
          });
        }
      } catch (e) {
        if (active) setListError((e as Error).message);
      } finally {
        if (active) setLoadingList(false);
      }
    }, 180);

    return () => {
      active = false;
      window.clearTimeout(timer);
    };
  }, [token, city, query, cuisine, maxPrice, minRating, openOnly]);

  // Fetch menu when a restaurant is selected
  useEffect(() => {
    if (!selectedRestaurantId) return;
    let active = true;
    (async () => {
      setLoadingMenu(true);
      setMenuError('');
      try {
        const res = await api.getMenu(token, selectedRestaurantId);
        if (!active) return;
        setMenuRestaurant(toRestaurantDetail(res.restaurant ?? {}));
        setMenuDishes((res.dishes ?? []).map(toMenuDish));
        const sp = (res as Record<string, unknown>).safety_profile as SafetyProfile | undefined;
        setSafetyProfile(sp ?? null);
      } catch (e) {
        if (active) setMenuError((e as Error).message);
      } finally {
        if (active) setLoadingMenu(false);
      }
    })();

    return () => {
      active = false;
    };
  }, [token, selectedRestaurantId]);

  const visibleMenuDishes = useMemo(() => {
    const q = menuQuery.trim().toLowerCase();
    if (!q) return menuDishes;
    return menuDishes.filter(
      (d) =>
        d.name.toLowerCase().includes(q) ||
        d.veg_type.toLowerCase().includes(q) ||
        d.allergens.some((a) => a.toLowerCase().includes(q))
    );
  }, [menuDishes, menuQuery]);

  const hasActiveFilters = Boolean(query.trim() || cuisine || maxPrice || minRating || !openOnly);

  const resetFilters = () => {
    setQuery('');
    setCuisine('');
    setMaxPrice('');
    setMinRating('');
    setOpenOnly(true);
  };

  const handleOpenRestaurant = (restaurant: RestaurantSummary) => {
    setMenuQuery('');
    setMenuError('');
    setMenuRestaurant({
      id: restaurant.id,
      name: restaurant.name,
      city: restaurant.city,
      cuisine: restaurant.cuisine,
      rating: restaurant.rating,
      is_open: restaurant.is_open,
      open_hours: restaurant.open_hours,
    });
    setMenuDishes([]);
    setSelectedRestaurantId(restaurant.id);
  };

  const handleBackToList = () => {
    setSelectedRestaurantId(null);
    setMenuError('');
    setMenuQuery('');
  };

  const handleAddToCart = async (dishId: string) => {
    if (addingDishId) return;
    setAddingDishId(dishId);
    setMenuError('');
    try {
      const updated = await intelligenceApi.addToCart(token, dishId, 1, false);
      onCartUpdated(updated);
      setAddedDishId(dishId);
      window.setTimeout(() => {
        setAddedDishId((curr) => (curr === dishId ? null : curr));
      }, 1500);
    } catch (e) {
      const msg = (e as Error).message;
      if (
        msg.toLowerCase().includes('another restaurant') &&
        window.confirm('Replace your current basket with this restaurant?')
      ) {
        try {
          const updated = await intelligenceApi.addToCart(token, dishId, 1, true);
          onCartUpdated(updated);
          setAddedDishId(dishId);
          window.setTimeout(() => {
            setAddedDishId((curr) => (curr === dishId ? null : curr));
          }, 1500);
        } catch (retryErr) {
          setMenuError((retryErr as Error).message);
        }
      } else {
        setMenuError(msg);
      }
    } finally {
      setAddingDishId(null);
    }
  };

  // Menu Detail View
  if (selectedRestaurantId) {
    const restPhoto = menuRestaurant
      ? cuisinePhoto(menuRestaurant.name, menuRestaurant.cuisine, appliedDiet || undefined)
      : null;

    return (
      <div className="p-5 sm:p-7 space-y-6 bg-[#FFF8F1]/60 min-h-full">
        <button
          type="button"
          onClick={handleBackToList}
          className="inline-flex items-center gap-2 px-4 py-2 rounded-full bg-white hover:bg-[#fff3e6] border border-[#e7d9cb] text-xs font-bold text-[#111827] shadow-xs transition cursor-pointer"
        >
          <ArrowLeft className="w-3.5 h-3.5 text-[#FC8019]" />
          Back to restaurants
        </button>

        {/* Restaurant Banner */}
        {menuRestaurant && (
          <div className="rounded-3xl bg-white border border-[#f0e2d3] shadow-[0_10px_30px_rgba(101,64,28,0.07)] overflow-hidden grid md:grid-cols-[220px_1fr]">
            <div className="relative min-h-[160px] md:min-h-full bg-[#f5e7d8]">
              {restPhoto && (
                <img
                  src={restPhoto.url}
                  alt={menuRestaurant.name}
                  className="w-full h-full object-cover"
                />
              )}
              <span
                className={`absolute top-3 left-3 px-2.5 py-1 rounded-full text-[10px] font-extrabold uppercase tracking-wider shadow-sm ${
                  menuRestaurant.is_open
                    ? 'bg-[#16A34A] text-white'
                    : 'bg-[#111827]/85 text-white'
                }`}
              >
                {menuRestaurant.is_open ? 'Open Now' : 'Closed'}
              </span>
            </div>

            <div className="p-5 sm:p-6 flex flex-col justify-between gap-4">
              <div className="space-y-2">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="px-2.5 py-1 rounded-full bg-[#FC8019]/10 text-[#FC8019] text-[11px] font-extrabold uppercase tracking-wider">
                    {menuRestaurant.cuisine}
                  </span>
                  <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-amber-50 border border-amber-200/70 text-amber-800 text-xs font-bold">
                    <Star className="w-3.5 h-3.5 fill-amber-400 text-amber-400" />
                    {menuRestaurant.rating.toFixed(1)}
                  </span>
                  {menuRestaurant.open_hours && (
                    <span className="inline-flex items-center gap-1 text-xs font-medium text-[#64748B]">
                      <Clock className="w-3.5 h-3.5" />
                      {menuRestaurant.open_hours}
                    </span>
                  )}
                </div>

                <h2
                  className="text-2xl sm:text-3xl font-extrabold text-[#111827] tracking-tight"
                  style={HEADING_FONT}
                >
                  {menuRestaurant.name}
                </h2>
                <p className="text-xs text-[#64748B]">{menuRestaurant.city}</p>
              </div>

              <div className="flex flex-wrap items-center justify-between gap-3 pt-3 border-t border-[#f3e7da]">
                <div className="flex flex-wrap items-center gap-2 text-[11px]">
                  <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-[#16A34A]/10 text-[#16A34A] font-bold">
                    <ShieldCheck className="w-3.5 h-3.5" />
                    {menuDishes.length} safe dish{menuDishes.length === 1 ? '' : 'es'} shown
                  </span>
                  {safetyProfile && (
                    <span className="px-3 py-1 rounded-full bg-stone-100 text-[#111827] font-semibold">
                      Diet: {safetyProfile.diet.toUpperCase()}
                      {safetyProfile.excluded_allergens.length > 0
                        ? ` · Excluding ${safetyProfile.excluded_allergens.map(formatAllergen).join(', ')}`
                        : ''}
                    </span>
                  )}
                </div>

                <div className="relative min-w-[200px] flex-1 sm:flex-none sm:w-60">
                  <Search className="w-3.5 h-3.5 text-[#64748B] absolute left-3.5 top-1/2 -translate-y-1/2" />
                  <input
                    type="text"
                    value={menuQuery}
                    onChange={(e) => setMenuQuery(e.target.value)}
                    placeholder="Filter menu dishes..."
                    aria-label="Filter menu dishes"
                    className="w-full pl-9 pr-3 py-2 rounded-full border border-[#e5d9cc] bg-[#FFF8F1] text-xs focus:outline-none focus:ring-2 focus:ring-[#FC8019]/40"
                  />
                </div>
              </div>
            </div>
          </div>
        )}

        {menuError && (
          <div className="flex items-center gap-2 text-xs bg-red-50 border border-red-200 text-red-700 rounded-xl p-3">
            <AlertTriangle className="w-4 h-4 shrink-0" />
            <span>{menuError}</span>
          </div>
        )}

        {/* Menu Dish List */}
        {loadingMenu ? (
          <div className="grid sm:grid-cols-2 gap-4" role="status" aria-label="Loading menu">
            {Array.from({ length: 6 }, (_, i) => (
              <div key={i} className="genie-skeleton bg-white rounded-2xl">
                <div />
                <span />
                <span />
              </div>
            ))}
          </div>
        ) : visibleMenuDishes.length === 0 ? (
          <div className="rounded-2xl bg-white border border-[#f0e2d3] p-10 text-center space-y-2">
            <UtensilsCrossed className="w-8 h-8 text-[#FC8019]/60 mx-auto" />
            <p className="text-sm font-bold text-[#111827]">No matching safe dishes</p>
            <p className="text-xs text-[#64748B]">
              Try clearing your menu search filter or returning to another restaurant.
            </p>
          </div>
        ) : (
          <div className="grid sm:grid-cols-2 gap-4">
            {visibleMenuDishes.map((dish) => {
              const photo = cuisinePhoto(dish.name, menuRestaurant?.cuisine, dish.veg_type);
              const veg = vegBadgeStyle(dish.veg_type);
              const spice = spiceMeta(dish.spice_level);
              const isAdding = addingDishId === dish.id;
              const isAdded = addedDishId === dish.id;

              return (
                <article
                  key={dish.id}
                  className="bg-white rounded-2xl border border-[#f0e2d3] p-4 shadow-[0_4px_16px_rgba(101,64,28,0.05)] hover:border-[#f4c49c] hover:shadow-[0_12px_28px_rgba(101,64,28,0.09)] transition flex gap-3.5"
                >
                  {/* Dish Photo */}
                  <div className="w-24 h-24 shrink-0 rounded-2xl overflow-hidden border border-[#f0e2d3] bg-[#f5e7d8] relative">
                    <img
                      src={photo.url}
                      alt={dish.name}
                      loading="lazy"
                      className="w-full h-full object-cover"
                    />
                  </div>

                  {/* Dish Content */}
                  <div className="flex-1 min-w-0 flex flex-col gap-1.5">
                    <div className="flex flex-wrap items-center gap-1.5">
                      <span
                        className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-bold ${veg.pillBg} ${veg.pillText}`}
                      >
                        <span
                          className={`w-2.5 h-2.5 rounded-xs border ${veg.border} flex items-center justify-center`}
                        >
                          <span className={`w-1.5 h-1.5 rounded-full ${veg.dot}`} />
                        </span>
                        {veg.label}
                      </span>

                      {dish.jain_friendly && (
                        <span className="px-2 py-0.5 rounded-full bg-[#16A34A]/15 text-[#16A34A] text-[10px] font-extrabold">
                          Jain
                        </span>
                      )}

                      <span
                        className={`inline-flex items-center gap-0.5 text-[10px] font-bold ${spice.color}`}
                        title={`Spice level ${dish.spice_level}/5`}
                      >
                        {spice.flames > 0 && (
                          <span className="inline-flex">
                            {Array.from({ length: Math.min(spice.flames, 3) }, (_, idx) => (
                              <Flame key={idx} className="w-3 h-3" />
                            ))}
                          </span>
                        )}
                        {spice.label}
                      </span>
                    </div>

                    <h3
                      className="text-sm font-extrabold text-[#111827] leading-snug line-clamp-2"
                      style={HEADING_FONT}
                    >
                      {dish.name}
                    </h3>

                    <div className="flex flex-wrap items-center gap-2 text-[11px] text-[#64748B]">
                      <span className="inline-flex items-center gap-0.5 font-bold text-amber-600">
                        <Star className="w-3 h-3 fill-amber-400 text-amber-400" />
                        {dish.rating.toFixed(1)}
                      </span>
                      <span>·</span>
                      <span className="inline-flex items-center gap-0.5">
                        <Clock className="w-3 h-3" />
                        {dish.eta_minutes}m
                      </span>
                    </div>

                    {/* Declared Allergens */}
                    <div className="flex flex-wrap items-center gap-1 pt-0.5">
                      {dish.allergens.length > 0 ? (
                        dish.allergens.map((allergen) => (
                          <span
                            key={allergen}
                            className="px-2 py-0.5 rounded-full bg-amber-50 border border-amber-200/80 text-amber-800 text-[10px] font-semibold"
                          >
                            {formatAllergen(allergen)}
                          </span>
                        ))
                      ) : (
                        <span className="px-2 py-0.5 rounded-full bg-[#16A34A]/10 text-[#16A34A] text-[10px] font-semibold">
                          No declared allergens
                        </span>
                      )}
                    </div>

                    {/* Price & Add Button */}
                    <div className="flex items-center justify-between gap-2 pt-2 mt-auto border-t border-[#f4e8db]">
                      <span
                        className="text-base font-extrabold text-[#111827]"
                        style={HEADING_FONT}
                      >
                        ₹{dish.price}
                      </span>
                      <button
                        type="button"
                        disabled={isAdding || !menuRestaurant?.is_open}
                        onClick={() => handleAddToCart(dish.id)}
                        className={`px-3.5 py-1.5 rounded-full text-xs font-bold inline-flex items-center gap-1 transition cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed ${
                          isAdded
                            ? 'bg-[#16A34A] text-white'
                            : 'bg-[#FC8019] hover:bg-[#e56d0f] text-white shadow-sm shadow-[#FC8019]/25'
                        }`}
                      >
                        {isAdded ? (
                          <>
                            <Check className="w-3.5 h-3.5" />
                            Added
                          </>
                        ) : (
                          <>
                            <Plus className="w-3.5 h-3.5" />
                            {isAdding ? 'Adding...' : 'Add'}
                          </>
                        )}
                      </button>
                    </div>
                  </div>
                </article>
              );
            })}
          </div>
        )}
      </div>
    );
  }

  // Restaurants Browser View
  return (
    <div className="p-5 sm:p-7 space-y-6 bg-[#FFF8F1]/60 min-h-full">
      {/* Section Header */}
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <span className="text-[11px] font-extrabold uppercase tracking-[0.14em] text-[#FC8019]">
            Restaurants &amp; Menus · {city}
          </span>
          <h2
            className="text-2xl sm:text-3xl font-extrabold text-[#111827] tracking-tight mt-0.5"
            style={HEADING_FONT}
          >
            Browse <span className="text-[#FC8019]">Safe</span> Kitchens
          </h2>
          <p className="text-xs text-[#64748B] mt-1">
            Every restaurant count and starting price reflects dishes verified for your diet and
            allergen profile.
          </p>
        </div>

        <span className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-full bg-white border border-[#f0e2d3] text-xs font-bold text-[#111827] shadow-xs">
          <Store className="w-3.5 h-3.5 text-[#FC8019]" />
          {restaurants.length} restaurant{restaurants.length === 1 ? '' : 's'} found
        </span>
      </div>

      {/* Filters Bar */}
      <div className="bg-white rounded-3xl border border-[#f0e2d3] p-4 shadow-[0_6px_20px_rgba(101,64,28,0.05)] space-y-3">
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-12 gap-3 items-center">
          {/* Search query */}
          <div className="relative lg:col-span-4">
            <Search className="w-4 h-4 text-[#64748B] absolute left-3.5 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Search restaurant, dish, or cuisine..."
              aria-label="Search restaurants"
              className="w-full pl-10 pr-4 py-2.5 rounded-xl border border-[#e5d9cc] bg-[#FFF8F1]/60 text-xs font-medium text-[#111827] focus:outline-none focus:ring-2 focus:ring-[#FC8019]/40"
            />
          </div>

          {/* Cuisine dropdown */}
          <div className="lg:col-span-2">
            <select
              aria-label="Filter by cuisine"
              value={cuisine}
              onChange={(e) => setCuisine(e.target.value)}
              className="w-full px-3 py-2.5 rounded-xl border border-[#e5d9cc] bg-white text-xs font-semibold text-[#111827] focus:outline-none focus:ring-2 focus:ring-[#FC8019]/40"
            >
              <option value="">All Cuisines</option>
              {knownCuisines.map((c) => (
                <option key={c} value={c}>
                  {c}
                </option>
              ))}
            </select>
          </div>

          {/* Max price */}
          <div className="lg:col-span-2">
            <select
              aria-label="Maximum dish price"
              value={maxPrice}
              onChange={(e) => setMaxPrice(e.target.value)}
              className="w-full px-3 py-2.5 rounded-xl border border-[#e5d9cc] bg-white text-xs font-semibold text-[#111827] focus:outline-none focus:ring-2 focus:ring-[#FC8019]/40"
            >
              <option value="">Any Max Price</option>
              <option value="200">Under ₹200</option>
              <option value="300">Under ₹300</option>
              <option value="450">Under ₹450</option>
              <option value="600">Under ₹600</option>
              <option value="1000">Under ₹1000</option>
            </select>
          </div>

          {/* Min rating */}
          <div className="lg:col-span-2">
            <select
              aria-label="Minimum rating"
              value={minRating}
              onChange={(e) => setMinRating(e.target.value)}
              className="w-full px-3 py-2.5 rounded-xl border border-[#e5d9cc] bg-white text-xs font-semibold text-[#111827] focus:outline-none focus:ring-2 focus:ring-[#FC8019]/40"
            >
              <option value="">Any Rating</option>
              <option value="3.5">3.5+ Stars</option>
              <option value="4.0">4.0+ Stars</option>
              <option value="4.3">4.3+ Stars</option>
              <option value="4.5">4.5+ Stars</option>
            </select>
          </div>

          {/* Open-only toggle */}
          <div className="lg:col-span-2 flex items-center justify-between lg:justify-end gap-2">
            <label className="inline-flex items-center gap-2 cursor-pointer select-none px-3 py-2 rounded-xl border border-[#e5d9cc] bg-[#FFF8F1] hover:bg-[#fff0e0] transition w-full justify-center">
              <input
                type="checkbox"
                checked={openOnly}
                onChange={(e) => setOpenOnly(e.target.checked)}
                className="accent-[#FC8019] w-3.5 h-3.5 rounded"
              />
              <span className="text-xs font-bold text-[#111827]">Open only</span>
            </label>
          </div>
        </div>

        {hasActiveFilters && (
          <div className="flex items-center justify-between pt-2 border-t border-[#f4e8db] text-[11px]">
            <span className="text-[#64748B] font-medium">
              Active filters applied{appliedDiet ? ` · Safety diet: ${appliedDiet.toUpperCase()}` : ''}
            </span>
            <button
              type="button"
              onClick={resetFilters}
              className="inline-flex items-center gap-1 font-bold text-[#FC8019] hover:text-[#e56d0f] cursor-pointer"
            >
              <RotateCcw className="w-3 h-3" />
              Reset filters
            </button>
          </div>
        )}
      </div>

      {listError && (
        <div className="flex items-center gap-2 text-xs bg-red-50 border border-red-200 text-red-700 rounded-xl p-3">
          <AlertTriangle className="w-4 h-4 shrink-0" />
          <span>{listError}</span>
        </div>
      )}

      {/* Restaurant Cards Grid */}
      {loadingList ? (
        <div
          className="grid sm:grid-cols-2 xl:grid-cols-3 gap-5"
          role="status"
          aria-label="Loading restaurants"
        >
          {Array.from({ length: 6 }, (_, i) => (
            <div key={i} className="genie-skeleton bg-white rounded-3xl">
              <div />
              <span />
              <span />
            </div>
          ))}
        </div>
      ) : restaurants.length === 0 ? (
        <div className="rounded-3xl bg-white border border-[#f0e2d3] p-12 text-center space-y-3">
          <Store className="w-10 h-10 text-[#FC8019]/60 mx-auto" />
          <h3 className="text-lg font-extrabold text-[#111827]" style={HEADING_FONT}>
            No matching restaurants found
          </h3>
          <p className="text-xs text-[#64748B] max-w-md mx-auto">
            Try relaxing your price, rating, cuisine, or open-only filter to see more safe kitchens
            in {city}.
          </p>
          {hasActiveFilters && (
            <button
              type="button"
              onClick={resetFilters}
              className="px-5 py-2.5 rounded-full bg-[#FC8019] hover:bg-[#e56d0f] text-white text-xs font-bold transition cursor-pointer"
            >
              Clear All Filters
            </button>
          )}
        </div>
      ) : (
        <div className="grid sm:grid-cols-2 xl:grid-cols-3 gap-5">
          {restaurants.map((rest) => {
            const photo = cuisinePhoto(rest.name, rest.cuisine, appliedDiet || undefined);
            const priceBand = '₹'.repeat(Math.min(Math.max(rest.price_band || 2, 1), 3));

            return (
              <button
                key={rest.id}
                type="button"
                onClick={() => handleOpenRestaurant(rest)}
                className="group text-left bg-white rounded-3xl border border-[#f0e2d3] overflow-hidden shadow-[0_6px_20px_rgba(101,64,28,0.06)] hover:shadow-[0_18px_38px_rgba(101,64,28,0.12)] hover:border-[#f4c49c] hover:-translate-y-1 transition duration-200 flex flex-col cursor-pointer"
              >
                {/* Cover Photo */}
                <div className="relative aspect-[16/10] w-full bg-[#f5e7d8] overflow-hidden">
                  <img
                    src={photo.url}
                    alt={rest.name}
                    loading="lazy"
                    className="w-full h-full object-cover transition-transform duration-300 group-hover:scale-105"
                  />
                  <div
                    aria-hidden="true"
                    className="absolute inset-0 bg-gradient-to-t from-[#111827]/55 via-transparent to-transparent"
                  />

                  {/* Open / Closed Badge */}
                  <span
                    className={`absolute top-3 left-3 px-2.5 py-1 rounded-full text-[10px] font-extrabold uppercase tracking-wider shadow-sm ${
                      rest.is_open
                        ? 'bg-[#16A34A] text-white'
                        : 'bg-[#111827]/85 text-white'
                    }`}
                  >
                    {rest.is_open ? 'Open' : 'Closed'}
                  </span>

                  {/* Rating Pill */}
                  <span className="absolute top-3 right-3 inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-white/95 backdrop-blur text-[#111827] text-xs font-extrabold shadow-sm">
                    <Star className="w-3.5 h-3.5 fill-amber-400 text-amber-400" />
                    {rest.rating.toFixed(1)}
                  </span>

                  {/* Cuisine Chip over bottom-left */}
                  <span className="absolute bottom-3 left-3 px-2.5 py-1 rounded-full bg-white/90 backdrop-blur text-[#FC8019] text-[10px] font-extrabold uppercase tracking-wider">
                    {rest.cuisine}
                  </span>

                  {/* ETA Pill over bottom-right */}
                  <span className="absolute bottom-3 right-3 inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-[#111827]/80 backdrop-blur text-white text-[11px] font-bold">
                    <Clock className="w-3 h-3" />
                    {rest.estimated_eta_minutes}m
                  </span>
                </div>

                {/* Card Body */}
                <div className="p-4 flex-1 flex flex-col gap-2.5 w-full">
                  <div className="flex items-start justify-between gap-2">
                    <h3
                      className="text-base font-extrabold text-[#111827] leading-snug group-hover:text-[#FC8019] transition"
                      style={HEADING_FONT}
                    >
                      {rest.name}
                    </h3>
                    <span className="text-[11px] font-bold text-[#64748B] shrink-0">
                      {priceBand}
                    </span>
                  </div>

                  {/* Safe dish preview */}
                  {rest.sample_dishes.length > 0 && (
                    <p className="text-xs text-[#64748B] line-clamp-1">
                      {rest.sample_dishes.map((d) => d.name).join(' · ')}
                    </p>
                  )}

                  {/* Footer Meta */}
                  <div className="mt-auto pt-3 border-t border-[#f4e8db] flex items-center justify-between gap-2 text-xs">
                    <div>
                      <span className="text-[#64748B] text-[11px]">Safe dishes from </span>
                      <span
                        className="font-extrabold text-[#111827]"
                        style={HEADING_FONT}
                      >
                        ₹{rest.min_safe_dish_price}
                      </span>
                    </div>
                    <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-[#16A34A]/10 text-[#16A34A] text-[11px] font-bold">
                      <ShieldCheck className="w-3 h-3" />
                      {rest.safe_dish_count} safe
                    </span>
                  </div>
                </div>
              </button>
            );
          })}
        </div>
      )}
    </div>
  );
};
