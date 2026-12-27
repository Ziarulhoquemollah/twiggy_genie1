import { clsx, type ClassValue } from 'clsx';
import { twMerge } from 'tailwind-merge';

export function cn(...inputs: ClassValue[]) {
  return twMerge(clsx(inputs));
}

export const API_URL =
  process.env.NEXT_PUBLIC_API_URL !== undefined
    ? process.env.NEXT_PUBLIC_API_URL
    : '';

export function getMcpUrl(): string {
  if (process.env.NEXT_PUBLIC_MCP_URL) return process.env.NEXT_PUBLIC_MCP_URL;
  if (typeof window !== 'undefined') return `${window.location.origin}/mcp`;
  return 'http://localhost:3000/mcp';
}

export const MCP_URL =
  process.env.NEXT_PUBLIC_MCP_URL || 'http://localhost:3000/mcp';

export function getStoredToken(): string | null {
  if (typeof window === 'undefined') return null;
  return localStorage.getItem('twiggy_token');
}

export function setStoredToken(token: string | null) {
  if (typeof window === 'undefined') return;
  if (token) localStorage.setItem('twiggy_token', token);
  else localStorage.removeItem('twiggy_token');
}

export class ApiError extends Error {
  code: string;
  status: number;
  details?: unknown;
  constructor(status: number, code: string, message: string, details?: unknown) {
    super(message);
    this.status = status;
    this.code = code;
    this.details = details;
  }
}

export async function apiFetch<T = unknown>(
  path: string,
  options: RequestInit & { token?: string | null } = {},
): Promise<T> {
  const token = options.token !== undefined ? options.token : getStoredToken();
  const headers: Record<string, string> = {
    'Content-Type': 'application/json',
    ...((options.headers as Record<string, string>) || {}),
  };
  if (token) {
    headers.Authorization = `Bearer ${token}`;
  }

  const res = await fetch(`${API_URL}${path}`, {
    ...options,
    headers,
  });

  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    throw new ApiError(
      res.status,
      data?.error?.code || 'REQUEST_FAILED',
      data?.error?.message || `Request failed with status ${res.status}`,
      data?.error?.details,
    );
  }
  return data as T;
}

export interface UserProfile {
  id: string;
  name: string;
  email: string;
  role: 'USER' | 'ADMIN';
  city: string;
  address: string;
  latitude: number;
  longitude: number;
  diet: 'veg' | 'nonveg' | 'eggetarian' | 'jain';
  allergens: string[];
  budget: number;
}

export interface RestaurantSummary {
  id: string;
  name: string;
  city: string;
  cuisine: string;
  description: string;
  rating: number;
  open_hours: string;
  is_open: boolean;
  accepting_orders: boolean;
  availability_reason: string | null;
  price_band: number;
  distance_km: number;
  eta_minutes: number;
  average_price?: number;
  min_price?: number;
  matching_dish_count?: number;
  matching_dishes?: DishItem[];
}

export interface DishItem {
  id: string;
  restaurant_id: string;
  restaurant_name?: string;
  name: string;
  veg_type: 'veg' | 'egg' | 'nonveg';
  jain_friendly: boolean;
  spice_level: number;
  allergens: string[];
  price: number;
  prep_minutes: number;
  eta_minutes: number;
  rating: number;
  is_available?: boolean;
  eligible_for_user?: boolean;
  safety_warnings?: string[];
}

export interface CartData {
  cart_id: string;
  version: number;
  restaurant: {
    id: string;
    name: string;
    city: string;
    cuisine: string;
    is_open: boolean;
    accepting_orders: boolean;
    open_hours: string;
  } | null;
  items: Array<{
    item_id: string;
    dish_id: string;
    restaurant_id: string;
    restaurant_name: string;
    dish_name: string;
    veg_type: string;
    jain_friendly: boolean;
    spice_level: number;
    allergens: string[];
    quantity: number;
    unit_price: number;
    total_price: number;
    prep_minutes: number;
  }>;
  item_count: number;
  subtotal: number;
  delivery_fee: number;
  total_amount: number;
  distance_km: number;
  eta_minutes: number;
  delivery_address: string;
  budget: number;
  exceeds_budget: boolean;
  requires_high_value_confirmation: boolean;
  free_delivery_shortfall: number;
}

export interface OrderData {
  order_id: string;
  user_id: string;
  status: 'PLACED' | 'ACCEPTED' | 'PREPARING' | 'OUT_FOR_DELIVERY' | 'DELIVERED' | 'CANCELLED';
  current_stage: string;
  restaurant: { id: string; name: string; city: string; cuisine: string };
  items: Array<{
    dish_id: string;
    dish_name: string;
    veg_type: string;
    jain_friendly: boolean;
    allergens: string[];
    quantity: number;
    unit_price: number;
    total_price: number;
  }>;
  subtotal: number;
  delivery_fee: number;
  total_amount: number;
  eta_minutes: number;
  delivery_address: string;
  cancellable: boolean;
  cancelled_reason: string | null;
  status_history: Array<{
    status: string;
    label: string;
    note: string | null;
    timestamp: string;
  }>;
  created_at: string;
  updated_at: string;
}

export const SUPPORTED_CITIES = ['Bengaluru', 'Mumbai', 'Delhi', 'Hyderabad', 'Chennai', 'Pune'];
export const SUPPORTED_CUISINES = [
  'South Indian',
  'North Indian',
  'Biryani',
  'Chinese',
  'Street Food',
  'Healthy',
  'Desserts',
  'Seafood',
];
export const ALLERGEN_OPTIONS = [
  { id: 'peanut', label: 'Peanuts' },
  { id: 'tree_nut', label: 'Tree Nuts' },
  { id: 'dairy', label: 'Dairy' },
  { id: 'gluten', label: 'Gluten' },
  { id: 'soy', label: 'Soy' },
  { id: 'egg', label: 'Egg' },
  { id: 'shellfish', label: 'Shellfish' },
];
