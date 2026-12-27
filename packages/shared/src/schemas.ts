import { z } from 'zod';

export const DietSchema = z.enum(['veg', 'nonveg', 'eggetarian', 'jain']);
export const VegTypeSchema = z.enum(['veg', 'egg', 'nonveg']);
export const OrderStatusSchema = z.enum([
  'PLACED',
  'ACCEPTED',
  'PREPARING',
  'OUT_FOR_DELIVERY',
  'DELIVERED',
  'CANCELLED',
]);

export const RegisterSchema = z.object({
  name: z.string().trim().min(2).max(80),
  email: z.string().trim().email().max(120),
  password: z.string().min(6).max(128),
  city: z.string().trim().min(2).max(60).optional(),
  address: z.string().trim().min(3).max(240).optional(),
  latitude: z.number().min(-90).max(90).optional(),
  longitude: z.number().min(-180).max(180).optional(),
  diet: z.string().optional(),
  allergens: z.array(z.string()).max(20).optional(),
  budget: z.number().int().min(50).max(50000).optional(),
});

export const LoginSchema = z.object({
  email: z.string().trim().email(),
  password: z.string().min(1),
});

export const ProfileUpdateSchema = z.object({
  name: z.string().trim().min(2).max(80).optional(),
  city: z.string().trim().min(2).max(60).optional(),
  address: z.string().trim().min(3).max(240).optional(),
  latitude: z.number().min(-90).max(90).optional(),
  longitude: z.number().min(-180).max(180).optional(),
  diet: z.string().optional(),
  allergens: z.array(z.string()).max(20).optional(),
  budget: z.number().int().min(50).max(50000).optional(),
});

export const EvalTokenSchema = z.object({
  name: z.string().trim().min(1).max(80).optional(),
  diet: z.string().default('veg'),
  allergens: z.array(z.string()).max(20).default([]),
  city: z.string().trim().min(2).max(60).default('Delhi'),
  address: z.string().trim().min(3).max(240).optional(),
  latitude: z.number().min(-90).max(90).optional(),
  longitude: z.number().min(-180).max(180).optional(),
  budget: z.number().int().min(50).max(50000).default(500),
});

export const AddressSchema = z.object({
  label: z.string().trim().min(1).max(40),
  addressLine: z.string().trim().min(4).max(240),
  city: z.string().trim().min(2).max(60),
  latitude: z.number().min(-90).max(90).optional(),
  longitude: z.number().min(-180).max(180).optional(),
  isDefault: z.boolean().optional(),
});

export const AddToCartSchema = z.object({
  dish_id: z.string().trim().min(1).max(40),
  quantity: z.number().int().min(1).max(25).default(1),
  replace_cart: z.boolean().optional(),
});

export const UpdateCartItemSchema = z.object({
  item_id: z.string().trim().min(1).max(80).optional(),
  dish_id: z.string().trim().min(1).max(40).optional(),
  quantity: z.number().int().min(0).max(25),
});

export const PlaceOrderSchema = z.object({
  confirmation_id: z.string().trim().min(8).max(200),
  confirm_high_value: z.boolean().optional(),
});

export const CancelOrderSchema = z.object({
  reason: z.string().trim().max(240).optional(),
});

// MCP Tool Input Schemas
export const McpSearchRestaurantsInputSchema = z.object({
  city: z.string().optional().describe('City to search in (Bengaluru, Mumbai, Delhi, Hyderabad, Chennai, Pune).'),
  cuisine: z.string().optional().describe('Cuisine filter (South Indian, North Indian, Chinese, Biryani, Street Food, Healthy, Desserts, Seafood).'),
  query: z.string().optional().describe('Optional restaurant or dish name keyword.'),
  diet: z.string().optional().describe('Dietary preference (veg, nonveg, eggetarian, jain). Defaults to authenticated user diet.'),
  budget: z.number().positive().optional().describe('Maximum dish price in INR.'),
  minimum_rating: z.number().min(0).max(5).optional().describe('Minimum restaurant rating (0 to 5).'),
  maximum_eta: z.number().positive().optional().describe('Maximum estimated delivery time in minutes.'),
  spice_level: z.number().int().min(0).max(5).optional().describe('Minimum or target spice level (0 to 5).'),
  max_spice_level: z.number().int().min(0).max(5).optional().describe('Maximum spice level (0 to 5).'),
  include_closed: z.boolean().optional().describe('Include closed restaurants in search results.'),
  limit: z.number().int().min(1).max(20).optional().describe('Max number of restaurants to return.'),
});

export const McpGetMenuInputSchema = z.object({
  restaurant_id: z.string().min(1).describe('Restaurant ID such as R001.'),
  include_ineligible: z.boolean().optional().describe('Whether to include dishes disallowed by user diet/allergens with warning flags.'),
});

export const McpAddToCartInputSchema = z.object({
  dish_id: z.string().min(1).describe('Dish ID such as D0001.'),
  quantity: z.number().int().min(1).max(25).default(1).describe('Quantity to add (1-25).'),
  replace_cart: z.boolean().optional().describe('If true and cart has another restaurant, clears previous cart first.'),
});

export const McpPreviewOrderInputSchema = z.object({});

export const McpPlaceOrderInputSchema = z.object({
  confirmation_id: z.string().min(8).describe('Cryptographically signed confirmation ID returned by preview_order.'),
  confirm_high_value: z.boolean().optional().describe('Required explicit second confirmation when order total exceeds ₹2,000.'),
});

export const McpTrackOrderInputSchema = z.object({
  order_id: z.string().min(1).describe('Order ID to track.'),
});

export const McpCancelOrderInputSchema = z.object({
  order_id: z.string().min(1).describe('Order ID to cancel.'),
  reason: z.string().max(240).optional().describe('Optional cancellation reason.'),
});

export const CANCELLABLE_ORDER_STATUSES = ['PLACED', 'ACCEPTED'] as const;
export const ORDER_LIFECYCLE_FLOW = [
  'PLACED',
  'ACCEPTED',
  'PREPARING',
  'OUT_FOR_DELIVERY',
  'DELIVERED',
] as const;

export function getTimeOfDayRecommendation(date: Date = new Date()): {
  slot: 'breakfast' | 'lunch' | 'snack' | 'dinner' | 'late_night';
  label: string;
  preferredCuisines: string[];
} {
  const formatter = new Intl.DateTimeFormat('en-GB', {
    timeZone: 'Asia/Kolkata',
    hour: '2-digit',
    hour12: false,
  });
  const hour = Number(formatter.format(date)) % 24;
  if (hour >= 5 && hour < 11) {
    return { slot: 'breakfast', label: 'Good Morning — Breakfast Picks', preferredCuisines: ['South Indian', 'Healthy'] };
  }
  if (hour >= 11 && hour < 16) {
    return { slot: 'lunch', label: 'Afternoon Cravings — Lunch Specials', preferredCuisines: ['Biryani', 'North Indian', 'Healthy'] };
  }
  if (hour >= 16 && hour < 19) {
    return { slot: 'snack', label: 'Evening Bites — Chai & Snacks', preferredCuisines: ['Street Food', 'Desserts'] };
  }
  if (hour >= 19 && hour < 23) {
    return { slot: 'dinner', label: 'Tonight’s Dinner Favourites', preferredCuisines: ['North Indian', 'Chinese', 'Biryani', 'Seafood'] };
  }
  return { slot: 'late_night', label: 'Late Night Cravings', preferredCuisines: ['Biryani', 'Chinese', 'Desserts'] };
}
