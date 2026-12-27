import crypto from 'node:crypto';
import type { OrderStatus, User } from '@prisma/client';
import {
  CANCELLABLE_ORDER_STATUSES,
  HIGH_VALUE_CONFIRMATION_THRESHOLD,
  calculateCartTotals,
  calculateDeliveryEta,
  checkRestaurantAvailability,
  isDishAllowedForDiet,
  isDishSafeForAllergens,
} from '@twiggy/shared';
import { config } from '../config.js';
import { prisma } from '../db.js';
import { AppError } from '../errors.js';
import { getFormattedCart } from './cartService.js';
import { resolveUserCoords } from './catalogService.js';
import { emitOrderUpdate } from '../simulator/eventHub.js';

interface CartSnapshotItem {
  dishId: string;
  dishName: string;
  quantity: number;
  unitPrice: number;
  totalPrice: number;
}

function snapshotSignature(items: CartSnapshotItem[]): string {
  return items
    .map((i) => `${i.dishId}:${i.quantity}:${i.unitPrice}`)
    .sort()
    .join('|');
}

export async function previewOrder(user: User) {
  const cart = await getFormattedCart(user);
  if (cart.items.length === 0 || !cart.restaurant) {
    throw new AppError(400, 'EMPTY_CART', 'Your cart is empty. Add at least one dish before previewing an order.');
  }

  const restaurant = await prisma.restaurant.findUnique({ where: { id: cart.restaurant.id } });
  if (!restaurant) {
    throw new AppError(404, 'RESTAURANT_NOT_FOUND', 'Restaurant in cart no longer exists.');
  }

  // Revalidate availability
  const availability = checkRestaurantAvailability(restaurant, { hoursMode: config.hoursMode });
  if (!availability.open) {
    throw new AppError(409, 'RESTAURANT_CLOSED', availability.reason ?? 'Restaurant is closed.');
  }

  // Revalidate every cart item for availability, diet, and allergens
  const dbDishes = await prisma.dish.findMany({
    where: { id: { in: cart.items.map((i) => i.dish_id) } },
  });
  const dishMap = new Map(dbDishes.map((d) => [d.id, d]));

  const snapshotItems: CartSnapshotItem[] = [];
  for (const item of cart.items) {
    const dbDish = dishMap.get(item.dish_id);
    if (!dbDish || !dbDish.isAvailable) {
      throw new AppError(409, 'DISH_UNAVAILABLE', `Dish "${item.dish_name}" is no longer available.`);
    }
    const dietCheck = isDishAllowedForDiet(dbDish, user.diet);
    if (!dietCheck.allowed) {
      throw new AppError(400, 'DIET_VIOLATION', dietCheck.reason ?? 'Cart contains a dish violating your diet.');
    }
    const allergenCheck = isDishSafeForAllergens(dbDish.allergens, user.allergens);
    if (!allergenCheck.safe) {
      throw new AppError(400, 'ALLERGEN_VIOLATION', allergenCheck.reason ?? 'Cart contains a restricted allergen.');
    }
    snapshotItems.push({
      dishId: dbDish.id,
      dishName: dbDish.name,
      quantity: item.quantity,
      unitPrice: dbDish.price,
      totalPrice: dbDish.price * item.quantity,
    });
  }

  const userCoords = resolveUserCoords(user, restaurant.city);
  const token = `cfm_${crypto.randomBytes(24).toString('base64url')}`;
  const expiresAt = new Date(Date.now() + config.confirmationTtlSeconds * 1000);
  const requiresHighValue = cart.total_amount > HIGH_VALUE_CONFIRMATION_THRESHOLD;

  await prisma.orderConfirmation.create({
    data: {
      token,
      userId: user.id,
      restaurantId: restaurant.id,
      cartVersion: cart.version,
      cartSnapshot: snapshotItems as unknown as object,
      subtotal: cart.subtotal,
      deliveryFee: cart.delivery_fee,
      totalAmount: cart.total_amount,
      etaMinutes: cart.eta_minutes,
      deliveryAddress: user.address,
      deliveryLat: userCoords.latitude,
      deliveryLng: userCoords.longitude,
      requiresHighValue,
      highValueConfirmed: false,
      expiresAt,
    },
  });

  const warnings: string[] = [];
  if (cart.exceeds_budget) {
    warnings.push(
      `This order total (₹${cart.total_amount}) exceeds your configured budget of ₹${user.budget}.`,
    );
  }
  if (requiresHighValue) {
    warnings.push(
      `High-value order safety check: total exceeds ₹${HIGH_VALUE_CONFIRMATION_THRESHOLD}. Explicit additional confirmation (confirm_high_value: true) is required before placing.`,
    );
  }

  return {
    confirmation_id: token,
    confirmation_expires_at: expiresAt.toISOString(),
    ttl_seconds: config.confirmationTtlSeconds,
    restaurant: cart.restaurant,
    items: cart.items,
    subtotal: cart.subtotal,
    delivery_fee: cart.delivery_fee,
    total_amount: cart.total_amount,
    distance_km: cart.distance_km,
    eta_minutes: cart.eta_minutes,
    delivery_address: user.address,
    exceeds_budget: cart.exceeds_budget,
    requires_high_value_confirmation: requiresHighValue,
    warnings,
    next_step: requiresHighValue
      ? 'Ask the user for explicit high-value order confirmation (> ₹2,000), then call place_order with confirmation_id and confirm_high_value: true.'
      : 'Show this summary to the user and wait for explicit confirmation (e.g. "Yes, place the order") before calling place_order.',
  };
}

export async function placeOrder(
  user: User,
  input: { confirmationId: string; confirmHighValue?: boolean },
) {
  const confirmationToken = input.confirmationId?.trim();
  if (!confirmationToken) {
    throw new AppError(400, 'CONFIRMATION_REQUIRED', 'A valid confirmation_id from preview_order is required.');
  }

  const order = await prisma.$transaction(async (tx) => {
    const confirmation = await tx.orderConfirmation.findUnique({
      where: { token: confirmationToken },
    });

    if (!confirmation) {
      throw new AppError(400, 'INVALID_CONFIRMATION', 'Confirmation ID does not exist. Call preview_order first.');
    }

    if (confirmation.userId !== user.id) {
      throw new AppError(403, 'CONFIRMATION_OWNERSHIP_MISMATCH', 'This confirmation ID belongs to a different user.');
    }

    if (confirmation.usedAt) {
      throw new AppError(409, 'CONFIRMATION_ALREADY_USED', 'This confirmation ID has already been used.');
    }

    if (confirmation.expiresAt.getTime() < Date.now()) {
      throw new AppError(410, 'CONFIRMATION_EXPIRED', 'This confirmation ID has expired. Please call preview_order again.');
    }

    // Re-read cart inside transaction
    const cart = await tx.cart.findUnique({
      where: { userId: user.id },
      include: {
        items: {
          include: { dish: true, restaurant: true },
        },
      },
    });

    if (!cart || cart.items.length === 0) {
      throw new AppError(400, 'EMPTY_CART', 'Your cart is empty and cannot be ordered.');
    }

    if (cart.version !== confirmation.cartVersion) {
      throw new AppError(
        409,
        'CART_CHANGED',
        'Your cart changed after preview_order. Please call preview_order again to confirm updated items.',
      );
    }

    const restaurant = cart.items[0].restaurant;
    if (restaurant.id !== confirmation.restaurantId) {
      throw new AppError(409, 'CART_CHANGED', 'Restaurant in cart changed after preview_order.');
    }

    // Ensure all items are from the same restaurant
    const hasMixed = cart.items.some((i) => i.restaurantId !== restaurant.id);
    if (hasMixed) {
      throw new AppError(409, 'MULTI_RESTAURANT_CONFLICT', 'Cart contains items from multiple restaurants.');
    }

    // Revalidate restaurant availability
    const availability = checkRestaurantAvailability(restaurant, { hoursMode: config.hoursMode });
    if (!availability.open) {
      throw new AppError(409, 'RESTAURANT_CLOSED', availability.reason ?? 'Restaurant is closed.');
    }

    // Revalidate every dish in DB
    const currentSnapshot: CartSnapshotItem[] = [];
    for (const item of cart.items) {
      if (!item.dish.isAvailable) {
        throw new AppError(409, 'DISH_UNAVAILABLE', `"${item.dish.name}" is no longer available.`);
      }
      const dietCheck = isDishAllowedForDiet(item.dish, user.diet);
      if (!dietCheck.allowed) {
        throw new AppError(400, 'DIET_VIOLATION', dietCheck.reason ?? 'Dietary violation detected.');
      }
      const allergenCheck = isDishSafeForAllergens(item.dish.allergens, user.allergens);
      if (!allergenCheck.safe) {
        throw new AppError(400, 'ALLERGEN_VIOLATION', allergenCheck.reason ?? 'Allergen violation detected.');
      }
      currentSnapshot.push({
        dishId: item.dish.id,
        dishName: item.dish.name,
        quantity: item.quantity,
        unitPrice: item.dish.price,
        totalPrice: item.dish.price * item.quantity,
      });
    }

    const savedSnapshot = confirmation.cartSnapshot as unknown as CartSnapshotItem[];
    if (snapshotSignature(savedSnapshot) !== snapshotSignature(currentSnapshot)) {
      throw new AppError(
        409,
        'CART_CHANGED',
        'Cart contents or prices changed after preview_order. Please preview again.',
      );
    }

    const userCoords = resolveUserCoords(user, restaurant.city);
    const maxPrep = Math.max(...cart.items.map((i) => i.dish.prepMinutes));
    const eta = calculateDeliveryEta(
      { latitude: restaurant.latitude, longitude: restaurant.longitude },
      userCoords,
      maxPrep,
    );
    const totals = calculateCartTotals(
      currentSnapshot.map((i) => ({ unitPrice: i.unitPrice, quantity: i.quantity })),
      eta.distanceKm,
      user.budget,
    );

    if (totals.totalAmount !== confirmation.totalAmount) {
      throw new AppError(
        409,
        'TOTAL_CHANGED',
        `Order total changed from ₹${confirmation.totalAmount} to ₹${totals.totalAmount}. Please preview again.`,
      );
    }

    if (totals.requiresHighValueConfirmation && !input.confirmHighValue) {
      throw new AppError(
        400,
        'HIGH_VALUE_CONFIRMATION_REQUIRED',
        `Order total ₹${totals.totalAmount} exceeds ₹${HIGH_VALUE_CONFIRMATION_THRESHOLD}. Explicit additional confirmation (confirm_high_value: true) is required.`,
      );
    }

    // Atomic conditional consume prevents race conditions / double placement
    const consumed = await tx.orderConfirmation.updateMany({
      where: {
        id: confirmation.id,
        userId: user.id,
        usedAt: null,
        expiresAt: { gt: new Date() },
      },
      data: {
        usedAt: new Date(),
        highValueConfirmed: Boolean(input.confirmHighValue),
      },
    });

    if (consumed.count !== 1) {
      throw new AppError(409, 'CONFIRMATION_ALREADY_USED', 'Confirmation ID was already consumed or expired.');
    }

    const nextAdvanceAt = config.orderSimEnabled
      ? new Date(Date.now() + config.orderSimIntervalMs)
      : null;

    const createdOrder = await tx.order.create({
      data: {
        userId: user.id,
        restaurantId: restaurant.id,
        confirmationId: confirmation.id,
        status: 'PLACED',
        subtotal: totals.subtotal,
        deliveryFee: totals.deliveryFee,
        totalAmount: totals.totalAmount,
        etaMinutes: eta.etaMinutes,
        deliveryAddress: user.address, // Always from user profile, never from untrusted restaurant data
        deliveryLat: userCoords.latitude,
        deliveryLng: userCoords.longitude,
        nextAdvanceAt,
        items: {
          create: cart.items.map((item) => ({
            dishId: item.dish.id,
            dishName: item.dish.name,
            vegType: item.dish.vegType,
            jainFriendly: item.dish.jainFriendly,
            allergens: item.dish.allergens,
            quantity: item.quantity,
            unitPrice: item.dish.price,
            totalPrice: item.dish.price * item.quantity,
          })),
        },
        statusHistory: {
          create: {
            status: 'PLACED',
            note: 'Order placed and sent to restaurant.',
          },
        },
      },
      include: {
        restaurant: true,
        items: true,
        statusHistory: { orderBy: { createdAt: 'asc' } },
      },
    });

    // Clear cart & bump version atomically
    await tx.cartItem.deleteMany({ where: { cartId: cart.id } });
    await tx.cart.update({
      where: { id: cart.id },
      data: { version: { increment: 1 } },
    });

    return createdOrder;
  });

  const formatted = formatOrder(order);
  emitOrderUpdate(formatted);
  return formatted;
}

export function formatOrder(order: {
  id: string;
  userId: string;
  restaurantId: string;
  status: OrderStatus;
  subtotal: number;
  deliveryFee: number;
  totalAmount: number;
  etaMinutes: number;
  deliveryAddress: string;
  cancelledReason: string | null;
  createdAt: Date;
  updatedAt: Date;
  restaurant: { id: string; name: string; city: string; cuisine: string };
  items: Array<{
    dishId: string;
    dishName: string;
    vegType: string;
    jainFriendly: boolean;
    allergens: string[];
    quantity: number;
    unitPrice: number;
    totalPrice: number;
  }>;
  statusHistory: Array<{ status: OrderStatus; note: string | null; createdAt: Date }>;
}) {
  return {
    order_id: order.id,
    user_id: order.userId,
    status: order.status,
    current_stage: stageLabel(order.status),
    restaurant: {
      id: order.restaurant.id,
      name: order.restaurant.name,
      city: order.restaurant.city,
      cuisine: order.restaurant.cuisine,
    },
    items: order.items.map((i) => ({
      dish_id: i.dishId,
      dish_name: i.dishName,
      veg_type: i.vegType,
      jain_friendly: i.jainFriendly,
      allergens: i.allergens,
      quantity: i.quantity,
      unit_price: i.unitPrice,
      total_price: i.totalPrice,
    })),
    subtotal: order.subtotal,
    delivery_fee: order.deliveryFee,
    total_amount: order.totalAmount,
    eta_minutes: order.etaMinutes,
    delivery_address: order.deliveryAddress,
    cancellable: (CANCELLABLE_ORDER_STATUSES as readonly string[]).includes(order.status),
    cancelled_reason: order.cancelledReason,
    status_history: order.statusHistory.map((h) => ({
      status: h.status,
      label: stageLabel(h.status),
      note: h.note,
      timestamp: h.createdAt.toISOString(),
    })),
    created_at: order.createdAt.toISOString(),
    updated_at: order.updatedAt.toISOString(),
  };
}

function stageLabel(status: OrderStatus): string {
  switch (status) {
    case 'PLACED':
      return 'Order Placed';
    case 'ACCEPTED':
      return 'Accepted by Restaurant';
    case 'PREPARING':
      return 'Preparing Your Food';
    case 'OUT_FOR_DELIVERY':
      return 'Out for Delivery';
    case 'DELIVERED':
      return 'Delivered';
    case 'CANCELLED':
      return 'Cancelled';
    default:
      return status;
  }
}

export async function listOrders(user: User) {
  const orders = await prisma.order.findMany({
    where: { userId: user.id },
    include: {
      restaurant: true,
      items: true,
      statusHistory: { orderBy: { createdAt: 'asc' } },
    },
    orderBy: { createdAt: 'desc' },
  });
  return {
    total: orders.length,
    orders: orders.map(formatOrder),
  };
}

export async function getOrderById(user: User, orderId: string) {
  const order = await prisma.order.findUnique({
    where: { id: orderId.trim() },
    include: {
      restaurant: true,
      items: true,
      statusHistory: { orderBy: { createdAt: 'asc' } },
    },
  });

  if (!order) {
    throw new AppError(404, 'ORDER_NOT_FOUND', `Order "${orderId}" was not found.`);
  }
  if (order.userId !== user.id && user.role !== 'ADMIN') {
    throw new AppError(403, 'FORBIDDEN', 'You do not have access to this order.');
  }

  return formatOrder(order);
}

export async function cancelOrder(user: User, orderId: string, reason?: string) {
  const order = await prisma.order.findUnique({
    where: { id: orderId.trim() },
    include: { restaurant: true, items: true, statusHistory: { orderBy: { createdAt: 'asc' } } },
  });

  if (!order) {
    throw new AppError(404, 'ORDER_NOT_FOUND', `Order "${orderId}" was not found.`);
  }
  if (order.userId !== user.id && user.role !== 'ADMIN') {
    throw new AppError(403, 'FORBIDDEN', 'You do not have permission to cancel this order.');
  }

  if (order.status === 'CANCELLED') {
    throw new AppError(409, 'ALREADY_CANCELLED', 'This order is already cancelled.');
  }

  if (!(CANCELLABLE_ORDER_STATUSES as readonly string[]).includes(order.status)) {
    throw new AppError(
      409,
      'NOT_CANCELLABLE',
      `Order cannot be cancelled once it reaches "${order.status}" stage.`,
    );
  }

  const note = reason?.trim() || 'Cancelled by customer.';
  const updated = await prisma.order.update({
    where: { id: order.id },
    data: {
      status: 'CANCELLED',
      cancelledReason: note,
      nextAdvanceAt: null,
      statusHistory: {
        create: {
          status: 'CANCELLED',
          note,
        },
      },
    },
    include: {
      restaurant: true,
      items: true,
      statusHistory: { orderBy: { createdAt: 'asc' } },
    },
  });

  const formatted = formatOrder(updated);
  emitOrderUpdate(formatted);
  return formatted;
}
