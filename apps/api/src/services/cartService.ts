import type { User } from '@prisma/client';
import {
  calculateCartTotals,
  calculateDeliveryEta,
  checkRestaurantAvailability,
  isDishAllowedForDiet,
  isDishSafeForAllergens,
} from '@twiggy/shared';
import { config } from '../config.js';
import { prisma } from '../db.js';
import { AppError } from '../errors.js';
import { resolveUserCoords } from './catalogService.js';

export interface FormattedCart {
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
  single_restaurant_policy: string;
}

async function ensureUserCart(userId: string) {
  return prisma.cart.upsert({
    where: { userId },
    update: {},
    create: { userId, version: 1 },
  });
}

export async function getFormattedCart(user: User): Promise<FormattedCart> {
  const cart = await prisma.cart.findUnique({
    where: { userId: user.id },
    include: {
      items: {
        include: {
          dish: true,
          restaurant: true,
        },
        orderBy: { createdAt: 'asc' },
      },
    },
  });

  if (!cart || cart.items.length === 0) {
    const ensured = cart ?? (await ensureUserCart(user.id));
    return {
      cart_id: ensured.id,
      version: ensured.version,
      restaurant: null,
      items: [],
      item_count: 0,
      subtotal: 0,
      delivery_fee: 0,
      total_amount: 0,
      distance_km: 0,
      eta_minutes: 0,
      delivery_address: user.address,
      budget: user.budget,
      exceeds_budget: false,
      requires_high_value_confirmation: false,
      free_delivery_shortfall: 0,
      single_restaurant_policy: 'One restaurant per checkout to ensure fresh single-rider delivery.',
    };
  }

  const restaurant = cart.items[0].restaurant;
  const userCoords = resolveUserCoords(user, restaurant.city);
  const maxPrep = Math.max(...cart.items.map((item) => item.dish.prepMinutes));
  const eta = calculateDeliveryEta(
    { latitude: restaurant.latitude, longitude: restaurant.longitude },
    userCoords,
    maxPrep,
  );
  const availability = checkRestaurantAvailability(restaurant, { hoursMode: config.hoursMode });

  // Always compute totals using LIVE database dish prices, never stale/client prices
  const pricedItems = cart.items.map((item) => ({
    item_id: item.id,
    dish_id: item.dishId,
    restaurant_id: item.restaurantId,
    restaurant_name: item.restaurant.name,
    dish_name: item.dish.name,
    veg_type: item.dish.vegType,
    jain_friendly: item.dish.jainFriendly,
    spice_level: item.dish.spiceLevel,
    allergens: item.dish.allergens,
    quantity: item.quantity,
    unit_price: item.dish.price,
    total_price: item.dish.price * item.quantity,
    prep_minutes: item.dish.prepMinutes,
  }));

  const totals = calculateCartTotals(
    pricedItems.map((i) => ({ unitPrice: i.unit_price, quantity: i.quantity })),
    eta.distanceKm,
    user.budget,
  );

  return {
    cart_id: cart.id,
    version: cart.version,
    restaurant: {
      id: restaurant.id,
      name: restaurant.name,
      city: restaurant.city,
      cuisine: restaurant.cuisine,
      is_open: restaurant.isOpen,
      accepting_orders: availability.open,
      open_hours: restaurant.openHours,
    },
    items: pricedItems,
    item_count: totals.itemCount,
    subtotal: totals.subtotal,
    delivery_fee: totals.deliveryFee,
    total_amount: totals.totalAmount,
    distance_km: eta.distanceKm,
    eta_minutes: eta.etaMinutes,
    delivery_address: user.address,
    budget: user.budget,
    exceeds_budget: totals.exceedsBudget,
    requires_high_value_confirmation: totals.requiresHighValueConfirmation,
    free_delivery_shortfall: totals.freeDeliveryShortfall,
    single_restaurant_policy: 'One restaurant per checkout to ensure fresh single-rider delivery.',
  };
}

export async function addToCart(
  user: User,
  input: { dishId: string; quantity: number; replaceCart?: boolean },
): Promise<FormattedCart> {
  const quantity = Math.floor(input.quantity);
  if (!Number.isFinite(quantity) || quantity < 1 || quantity > 25) {
    throw new AppError(400, 'INVALID_QUANTITY', 'Quantity must be an integer between 1 and 25.');
  }

  const normalizedDishId = input.dishId.trim().toUpperCase();
  const dish = await prisma.dish.findUnique({
    where: { id: normalizedDishId },
    include: { restaurant: true },
  });

  if (!dish) {
    throw new AppError(404, 'DISH_NOT_FOUND', `Dish "${input.dishId}" was not found.`);
  }

  if (!dish.isAvailable) {
    throw new AppError(409, 'DISH_UNAVAILABLE', `"${dish.name}" is currently unavailable.`);
  }

  // Server-side restaurant availability check
  const availability = checkRestaurantAvailability(dish.restaurant, { hoursMode: config.hoursMode });
  if (!availability.open) {
    throw new AppError(409, 'RESTAURANT_CLOSED', availability.reason ?? 'Restaurant is closed.');
  }

  // Server-side dietary restriction check
  const dietCheck = isDishAllowedForDiet(dish, user.diet);
  if (!dietCheck.allowed) {
    throw new AppError(400, 'DIET_VIOLATION', dietCheck.reason ?? 'Dish violates your dietary preference.', {
      dish_id: dish.id,
      dish_name: dish.name,
      veg_type: dish.vegType,
      jain_friendly: dish.jainFriendly,
      user_diet: user.diet,
    });
  }

  // Server-side allergen restriction check
  const allergenCheck = isDishSafeForAllergens(dish.allergens, user.allergens);
  if (!allergenCheck.safe) {
    throw new AppError(400, 'ALLERGEN_VIOLATION', allergenCheck.reason ?? 'Dish contains a restricted allergen.', {
      dish_id: dish.id,
      dish_name: dish.name,
      conflicts: allergenCheck.conflicts,
      dish_allergens: dish.allergens,
      user_allergens: user.allergens,
    });
  }

  await prisma.$transaction(async (tx) => {
    const cart = await tx.cart.upsert({
      where: { userId: user.id },
      update: {},
      create: { userId: user.id, version: 1 },
      include: { items: true },
    });

    const otherRestaurantItem = cart.items.find((i) => i.restaurantId !== dish.restaurantId);
    if (otherRestaurantItem) {
      if (!input.replaceCart) {
        const otherRest = await tx.restaurant.findUnique({ where: { id: otherRestaurantItem.restaurantId } });
        throw new AppError(
          409,
          'MULTI_RESTAURANT_CONFLICT',
          `Your cart already contains items from ${otherRest?.name ?? otherRestaurantItem.restaurantId}. Twiggy Genie supports one restaurant per checkout. Clear your cart or pass replace_cart: true to switch to ${dish.restaurant.name}.`,
          {
            current_restaurant_id: otherRestaurantItem.restaurantId,
            current_restaurant_name: otherRest?.name ?? otherRestaurantItem.restaurantId,
            new_restaurant_id: dish.restaurantId,
            new_restaurant_name: dish.restaurant.name,
          },
        );
      }
      await tx.cartItem.deleteMany({ where: { cartId: cart.id } });
    }

    const existing = otherRestaurantItem
      ? null
      : cart.items.find((i) => i.dishId === dish.id);

    if (existing) {
      const nextQty = existing.quantity + quantity;
      if (nextQty > 25) {
        throw new AppError(400, 'INVALID_QUANTITY', 'Maximum quantity per dish in cart is 25.');
      }
      await tx.cartItem.update({
        where: { id: existing.id },
        data: { quantity: nextQty, unitPrice: dish.price },
      });
    } else {
      await tx.cartItem.create({
        data: {
          cartId: cart.id,
          dishId: dish.id,
          restaurantId: dish.restaurantId,
          quantity,
          unitPrice: dish.price, // Always DB price
        },
      });
    }

    await tx.cart.update({
      where: { id: cart.id },
      data: { version: { increment: 1 } },
    });
  });

  return getFormattedCart(user);
}

export async function updateCartItem(
  user: User,
  input: { itemId?: string; dishId?: string; quantity: number },
): Promise<FormattedCart> {
  if (!input.itemId && !input.dishId) {
    throw new AppError(400, 'VALIDATION_ERROR', 'Either item_id or dish_id is required.');
  }

  const cart = await ensureUserCart(user.id);
  const item = await prisma.cartItem.findFirst({
    where: {
      cartId: cart.id,
      ...(input.itemId ? { id: input.itemId } : {}),
      ...(input.dishId ? { dishId: input.dishId.trim().toUpperCase() } : {}),
    },
    include: { dish: true },
  });

  if (!item) {
    throw new AppError(404, 'CART_ITEM_NOT_FOUND', 'Cart item not found for this user.');
  }

  await prisma.$transaction(async (tx) => {
    if (input.quantity <= 0) {
      await tx.cartItem.delete({ where: { id: item.id } });
    } else {
      if (input.quantity > 25) {
        throw new AppError(400, 'INVALID_QUANTITY', 'Quantity cannot exceed 25.');
      }
      await tx.cartItem.update({
        where: { id: item.id },
        data: { quantity: input.quantity, unitPrice: item.dish.price },
      });
    }
    await tx.cart.update({
      where: { id: cart.id },
      data: { version: { increment: 1 } },
    });
  });

  return getFormattedCart(user);
}

export async function removeCartItem(user: User, itemId: string): Promise<FormattedCart> {
  const cart = await ensureUserCart(user.id);
  const item = await prisma.cartItem.findFirst({
    where: {
      cartId: cart.id,
      OR: [{ id: itemId }, { dishId: itemId.trim().toUpperCase() }],
    },
  });
  if (!item) {
    throw new AppError(404, 'CART_ITEM_NOT_FOUND', 'Cart item not found for this user.');
  }

  await prisma.$transaction([
    prisma.cartItem.delete({ where: { id: item.id } }),
    prisma.cart.update({ where: { id: cart.id }, data: { version: { increment: 1 } } }),
  ]);

  return getFormattedCart(user);
}

export async function clearCart(user: User): Promise<FormattedCart> {
  const cart = await ensureUserCart(user.id);
  await prisma.$transaction([
    prisma.cartItem.deleteMany({ where: { cartId: cart.id } }),
    prisma.cart.update({ where: { id: cart.id }, data: { version: { increment: 1 } } }),
  ]);
  return getFormattedCart(user);
}
