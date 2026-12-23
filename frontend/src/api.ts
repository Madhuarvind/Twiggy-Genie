import type { Cart, Order, OrderPreview, User } from './types';

async function apiFetch<T>(path: string, token: string | null, options: RequestInit = {}): Promise<T> {
  const headers: Record<string, string> = {
    'Content-Type': 'application/json',
    ...((options.headers as Record<string, string>) || {}),
  };
  if (token) {
    headers['Authorization'] = `Bearer ${token}`;
  }
  const res = await fetch(path, { ...options, headers });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    throw new Error(data.detail || `Request failed (${res.status})`);
  }
  return data as T;
}

export const api = {
  login: (email: string, password: string) =>
    apiFetch<{ token: string; user: User }>('/api/auth/login', null, {
      method: 'POST',
      body: JSON.stringify({ email, password }),
    }),

  signup: (payload: {
    email: string;
    password: string;
    name: string;
    city: string;
    address: string;
    diet: string;
    allergens: string[];
    default_budget: number;
  }) =>
    apiFetch<{ token: string; user: User }>('/api/auth/signup', null, {
      method: 'POST',
      body: JSON.stringify(payload),
    }),

  getProfile: (token: string) =>
    apiFetch<{ user: User; preferences: { favorite_restaurants: { name: string }[]; frequent_dishes: { name: string }[] } }>(
      '/api/profile',
      token
    ),

  updateProfile: (token: string, payload: Partial<User>) =>
    apiFetch<{ user: User }>('/api/profile', token, {
      method: 'PUT',
      body: JSON.stringify(payload),
    }),

  getCart: (token: string) => apiFetch<Cart>('/api/cart', token),

  updateCartItem: (token: string, dishId: string, quantity: number) =>
    apiFetch<Cart>(`/api/cart/items/${dishId}`, token, {
      method: 'PATCH',
      body: JSON.stringify({ quantity }),
    }),

  clearCart: (token: string) =>
    apiFetch<Cart>('/api/cart', token, { method: 'DELETE' }),

  previewOrder: (token: string) =>
    apiFetch<OrderPreview>('/api/orders/preview', token, { method: 'POST' }),

  placeOrder: (token: string, confirmation_id: string, high_value_confirmed: boolean) =>
    apiFetch<Order>('/api/orders', token, {
      method: 'POST',
      body: JSON.stringify({ confirmation_id, high_value_confirmed }),
    }),

  getOrders: (token: string) => apiFetch<{ orders: Order[] }>('/api/orders', token),

  cancelOrder: (token: string, orderId: string) =>
    apiFetch<Order>(`/api/orders/${orderId}/cancel`, token, { method: 'POST' }),

  searchRestaurants: (token: string, params: Record<string, string>) => {
    const qs = new URLSearchParams(params).toString();
    return apiFetch<{ restaurants: Array<Record<string, unknown>> }>(`/api/restaurants?${qs}`, token);
  },

  getMenu: (token: string, restaurantId: string) =>
    apiFetch<{ restaurant: Record<string, unknown>; dishes: Array<Record<string, unknown>> }>(
      `/api/restaurants/${restaurantId}/menu`,
      token
    ),
};


export const intelligenceApi = {
  getRecommendations: (token: string, mode: string, budget: number) =>
    apiFetch<import('./types').SmartMatchResponse>(
      `/api/recommendations?mode=${encodeURIComponent(mode)}&budget=${budget}&limit=12`,
      token
    ),

  getShieldStatus: (token: string) =>
    apiFetch<import('./types').ShieldStatus>('/api/shield/status', token),

  addToCart: (token: string, dish_id: string, quantity = 1, replace_cart = false) =>
    apiFetch<import('./types').Cart>('/api/cart/items', token, {
      method: 'POST',
      body: JSON.stringify({ dish_id, quantity, replace_cart }),
    }),

  createGroupOrder: (token: string, restaurant_id: string) =>
    apiFetch<import('./types').GroupOrderSession>('/api/group-orders', token, {
      method: 'POST',
      body: JSON.stringify({ restaurant_id }),
    }),

  getGroupOrder: (token: string, code: string) =>
    apiFetch<import('./types').GroupOrderSession>(`/api/group-orders/${encodeURIComponent(code)}`, token),

  addGroupItem: (
    token: string,
    code: string,
    payload: {
      member_name: string;
      member_diet: string;
      member_allergens: string[];
      dish_id: string;
      quantity: number;
    }
  ) =>
    apiFetch<import('./types').GroupOrderSession>(`/api/group-orders/${encodeURIComponent(code)}/items`, token, {
      method: 'POST',
      body: JSON.stringify(payload),
    }),

  getInsights: (token: string) =>
    apiFetch<{
      total_tool_executions: number;
      total_guardrail_blocks: number;
      avg_tool_latency_ms: number;
      recent_events: Array<{
        id: string;
        event_type: string;
        name: string;
        status: string;
        duration_ms: number;
        detail: string;
        created_at: string | null;
      }>;
      eval_summary: Record<string, unknown> | null;
    }>('/api/insights', token),

  getMealPlans: (token: string, budget: number, maxEta = 45) =>
    apiFetch<{
      budget: number;
      max_eta: number;
      city: string;
      diet: string;
      excluded_allergens: string[];
      restaurants_checked: number;
      combos: Array<{
        combo_id: string;
        restaurant_id: string;
        restaurant_name: string;
        cuisine: string;
        total_price: number;
        budget_remaining: number;
        eta_minutes: number;
        avg_rating: number;
        score_100: number;
        items: Array<{ dish_id: string; name: string; price: number; veg_type: string; rating: number }>;
        why_chosen: string;
      }>;
    }>(`/api/meal-planner?budget=${budget}&max_eta=${maxEta}&limit=6`, token),

  addComboToCart: (token: string, dish_ids: string[], replace_cart = false) =>
    apiFetch<import('./types').Cart>('/api/cart/combo', token, {
      method: 'POST',
      body: JSON.stringify({ dish_ids, replace_cart }),
    }),

  getCartRecovery: (token: string, blocked_dish_id: string, max_budget?: number) => {
    const qs = new URLSearchParams({ blocked_dish_id });
    if (max_budget) qs.set('max_budget', String(max_budget));
    return apiFetch<{
      blocked_dish: { id: string; name: string; price: number; veg_type: string };
      blocked_reasons: string[];
      alternatives: Array<{
        dish_id: string;
        name: string;
        restaurant_id: string;
        restaurant_name: string;
        cuisine: string;
        veg_type: string;
        price: number;
        eta_minutes: number;
        rating: number;
        why_safe: string;
      }>;
    }>(`/api/cart/recovery?${qs.toString()}`, token);
  },

  getMemory: (token: string) =>
    apiFetch<{
      order_count: number;
      average_order_value: number;
      preferred_spice_level: number | null;
      context_tip: string;
      favorite_restaurants: Array<{ restaurant_id: string; name: string; count: number }>;
      frequent_dishes: Array<{ dish_id: string; name: string; count: number }>;
    }>('/api/memory', token),
};
