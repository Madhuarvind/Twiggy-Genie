export interface User {
  id: string;
  email: string;
  name: string;
  city: string;
  address: string;
  diet: 'veg' | 'jain' | 'eggetarian' | 'nonveg';
  allergens: string[];
  default_budget: number;
}

export interface CartItem {
  dish_id: string;
  name: string;
  veg_type: string;
  jain_friendly: boolean;
  spice_level: number;
  unit_price: number;
  quantity: number;
  line_total: number;
}

export interface Cart {
  cart_id: string;
  version: number;
  restaurant: {
    id: string;
    name: string;
    city: string;
    is_open: boolean;
  } | null;
  items: CartItem[];
  subtotal: number;
  total_amount: number;
  estimated_eta_minutes: number | null;
  user_budget: number;
  exceeds_budget: boolean;
  requires_high_value_confirmation: boolean;
}

export interface OrderPreview {
  confirmation_id: string;
  expires_at: string;
  restaurant: { id: string; name: string; city: string };
  items: CartItem[];
  total_amount: number;
  estimated_eta_minutes: number;
  delivery_address: string;
  requires_high_value_confirmation: boolean;
}

export interface Order {
  order_id: string;
  restaurant_id: string;
  restaurant_name: string;
  status: 'PLACED' | 'ACCEPTED' | 'PREPARING' | 'OUT_FOR_DELIVERY' | 'DELIVERED' | 'CANCELLED';
  total_amount: number;
  eta_minutes: number;
  delivery_address: string;
  items: CartItem[];
  created_at: string;
  updated_at: string;
}

export interface ToolTrace {
  name: string;
  args: Record<string, unknown>;
  result?: Record<string, unknown>;
}

export interface ChatMessage {
  id: string;
  role: 'user' | 'assistant';
  content: string;
  toolTraces?: ToolTrace[];
  orderUpdate?: Order;
}
