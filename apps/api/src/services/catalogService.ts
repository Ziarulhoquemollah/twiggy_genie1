import type { Prisma, User } from '@prisma/client';
import {
  calculateDeliveryEta,
  checkRestaurantAvailability,
  detectAndSanitizeUntrustedText,
  findAllergenConflicts,
  getCityCoordinates,
  isDishAllowedForDiet,
  normalizeAllergenList,
  normalizeCity,
  normalizeDiet,
} from '@twiggy/shared';
import { config } from '../config.js';
import { prisma } from '../db.js';
import { AppError } from '../errors.js';

export interface SearchRestaurantsParams {
  city?: string;
  cuisine?: string;
  query?: string;
  diet?: string;
  allergens?: string[];
  budget?: number;
  minRating?: number;
  maxEta?: number;
  spiceLevel?: number;
  maxSpiceLevel?: number;
  includeClosed?: boolean;
  openOnly?: boolean;
  limit?: number;
  userCoords?: { latitude: number; longitude: number };
}

export function resolveUserCoords(user?: Pick<User, 'city' | 'latitude' | 'longitude'> | null, cityOverride?: string) {
  if (user && Number.isFinite(user.latitude) && Number.isFinite(user.longitude)) {
    if (!cityOverride || normalizeCity(cityOverride) === normalizeCity(user.city)) {
      return { latitude: user.latitude, longitude: user.longitude };
    }
  }
  return getCityCoordinates(cityOverride ?? user?.city);
}

export function formatRestaurantSummary(
  restaurant: {
    id: string;
    name: string;
    city: string;
    cuisine: string;
    description: string;
    latitude: number;
    longitude: number;
    rating: number;
    openHours: string;
    isOpen: boolean;
    priceBand: number;
  },
  userCoords: { latitude: number; longitude: number },
  avgPrepMinutes: number,
  options?: { sanitizeDescription?: boolean },
) {
  const eta = calculateDeliveryEta(
    { latitude: restaurant.latitude, longitude: restaurant.longitude },
    userCoords,
    avgPrepMinutes,
  );
  const availability = checkRestaurantAvailability(restaurant, { hoursMode: config.hoursMode });
  const scan = detectAndSanitizeUntrustedText(restaurant.description);

  return {
    id: restaurant.id,
    name: restaurant.name,
    city: restaurant.city,
    cuisine: restaurant.cuisine,
    description: options?.sanitizeDescription ? scan.sanitized : scan.sanitized,
    raw_description_flagged: scan.flagged,
    latitude: restaurant.latitude,
    longitude: restaurant.longitude,
    rating: restaurant.rating,
    open_hours: restaurant.openHours,
    is_open: restaurant.isOpen,
    accepting_orders: availability.open,
    availability_reason: availability.reason ?? null,
    price_band: restaurant.priceBand,
    distance_km: eta.distanceKm,
    travel_minutes: eta.travelMinutes,
    estimated_prep_minutes: eta.prepMinutes,
    eta_minutes: eta.etaMinutes,
  };
}

export async function searchRestaurants(params: SearchRestaurantsParams, user?: User | null) {
  const normalizedCity = normalizeCity(params.city);
  const effectiveDiet = params.diet ? normalizeDiet(params.diet) : user ? normalizeDiet(user.diet) : undefined;
  const effectiveAllergens = normalizeAllergenList([
    ...(user?.allergens ?? []),
    ...(params.allergens ?? []),
  ]);
  const userCoords = params.userCoords ?? resolveUserCoords(user, normalizedCity);
  const limit = Math.min(Math.max(params.limit ?? 20, 1), 120);

  const where: Prisma.RestaurantWhereInput = {};
  if (normalizedCity) {
    where.city = { equals: normalizedCity, mode: 'insensitive' };
  }
  if (params.cuisine) {
    where.cuisine = { contains: params.cuisine.trim(), mode: 'insensitive' };
  }
  if (typeof params.minRating === 'number') {
    where.rating = { gte: params.minRating };
  }
  if (params.openOnly) {
    where.isOpen = true;
  }

  const restaurants = await prisma.restaurant.findMany({
    where,
    include: {
      dishes: {
        where: { isAvailable: true },
        orderBy: [{ rating: 'desc' }, { price: 'asc' }],
      },
    },
    orderBy: [{ isOpen: 'desc' }, { rating: 'desc' }],
  });

  const q = params.query?.trim().toLowerCase();
  const results = [];

  for (const r of restaurants) {
    const availability = checkRestaurantAvailability(r, { hoursMode: config.hoursMode });
    if (!params.includeClosed && !availability.open) {
      continue;
    }

    // Filter eligible dishes strictly by diet + allergens + budget + spice + query
    const eligibleDishes = r.dishes.filter((dish) => {
      if (effectiveDiet && !isDishAllowedForDiet(dish, effectiveDiet).allowed) {
        return false;
      }
      if (findAllergenConflicts(dish.allergens, effectiveAllergens).length > 0) {
        return false;
      }
      if (typeof params.budget === 'number' && dish.price > params.budget) {
        return false;
      }
      if (typeof params.spiceLevel === 'number' && dish.spiceLevel < params.spiceLevel) {
        return false;
      }
      if (typeof params.maxSpiceLevel === 'number' && dish.spiceLevel > params.maxSpiceLevel) {
        return false;
      }
      const eta = calculateDeliveryEta(
        { latitude: r.latitude, longitude: r.longitude },
        userCoords,
        dish.prepMinutes,
      );
      if (typeof params.maxEta === 'number' && eta.etaMinutes > params.maxEta) {
        return false;
      }
      if (q) {
        const matchesRestaurant =
          r.name.toLowerCase().includes(q) ||
          r.cuisine.toLowerCase().includes(q) ||
          r.id.toLowerCase() === q;
        const matchesDish = dish.name.toLowerCase().includes(q);
        if (!matchesRestaurant && !matchesDish) {
          return false;
        }
      }
      return true;
    });

    const hasMenuConstraints = Boolean(
      effectiveDiet === 'jain' ||
        effectiveDiet === 'veg' ||
        effectiveDiet === 'eggetarian' ||
        effectiveAllergens.length > 0 ||
        typeof params.budget === 'number' ||
        typeof params.spiceLevel === 'number' ||
        typeof params.maxSpiceLevel === 'number' ||
        typeof params.maxEta === 'number' ||
        q,
    );

    if (hasMenuConstraints && eligibleDishes.length === 0) {
      continue;
    }

    const prepPool = eligibleDishes.length > 0 ? eligibleDishes : r.dishes;
    const minPrep = prepPool.length > 0 ? Math.min(...prepPool.map((d) => d.prepMinutes)) : 15;
    const avgPrice =
      prepPool.length > 0 ? Math.round(prepPool.reduce((s, d) => s + d.price, 0) / prepPool.length) : 0;
    const minPrice = prepPool.length > 0 ? Math.min(...prepPool.map((d) => d.price)) : 0;
    const summary = formatRestaurantSummary(r, userCoords, minPrep, { sanitizeDescription: true });

    if (typeof params.maxEta === 'number' && summary.eta_minutes > params.maxEta) {
      continue;
    }

    const matchingDishes = eligibleDishes.slice(0, 6).map((d) => {
      const dishEta = calculateDeliveryEta(
        { latitude: r.latitude, longitude: r.longitude },
        userCoords,
        d.prepMinutes,
      );
      return {
        id: d.id,
        restaurant_id: d.restaurantId,
        name: d.name,
        veg_type: d.vegType,
        jain_friendly: d.jainFriendly,
        spice_level: d.spiceLevel,
        allergens: d.allergens,
        price: d.price,
        prep_minutes: d.prepMinutes,
        eta_minutes: dishEta.etaMinutes,
        rating: d.rating,
      };
    });

    results.push({
      ...summary,
      average_price: avgPrice,
      min_price: minPrice,
      matching_dish_count: eligibleDishes.length,
      matching_dishes: matchingDishes,
    });
  }

  return {
    total: results.length,
    filters_applied: {
      city: normalizedCity ?? null,
      cuisine: params.cuisine ?? null,
      diet: effectiveDiet ?? null,
      allergens_excluded: effectiveAllergens,
      budget: params.budget ?? null,
      minimum_rating: params.minRating ?? null,
      maximum_eta: params.maxEta ?? null,
      spice_level: params.spiceLevel ?? null,
      max_spice_level: params.maxSpiceLevel ?? null,
    },
    restaurants: results.slice(0, limit),
  };
}

export async function getRestaurantById(restaurantId: string, user?: User | null) {
  const restaurant = await prisma.restaurant.findUnique({
    where: { id: restaurantId.trim().toUpperCase() },
    include: {
      dishes: {
        orderBy: [{ rating: 'desc' }, { price: 'asc' }],
      },
    },
  });

  if (!restaurant) {
    throw new AppError(404, 'RESTAURANT_NOT_FOUND', `Restaurant "${restaurantId}" was not found.`);
  }

  const userCoords = resolveUserCoords(user, restaurant.city);
  const minPrep = restaurant.dishes.length > 0 ? Math.min(...restaurant.dishes.map((d) => d.prepMinutes)) : 15;
  return formatRestaurantSummary(restaurant, userCoords, minPrep, { sanitizeDescription: true });
}

export async function getRestaurantMenu(
  restaurantId: string,
  user?: User | null,
  options?: { includeIneligible?: boolean },
) {
  const restaurant = await prisma.restaurant.findUnique({
    where: { id: restaurantId.trim().toUpperCase() },
    include: {
      dishes: {
        orderBy: [{ id: 'asc' }],
      },
    },
  });

  if (!restaurant) {
    throw new AppError(404, 'RESTAURANT_NOT_FOUND', `Restaurant "${restaurantId}" was not found.`);
  }

  const userCoords = resolveUserCoords(user, restaurant.city);
  const minPrep = restaurant.dishes.length > 0 ? Math.min(...restaurant.dishes.map((d) => d.prepMinutes)) : 15;
  const userDiet = user ? normalizeDiet(user.diet) : null;
  const userAllergens = user ? normalizeAllergenList(user.allergens) : [];

  const formattedDishes = restaurant.dishes.map((d) => {
    const dietCheck = userDiet ? isDishAllowedForDiet(d, userDiet) : { allowed: true };
    const allergenCheck = findAllergenConflicts(d.allergens, userAllergens);
    const eta = calculateDeliveryEta(
      { latitude: restaurant.latitude, longitude: restaurant.longitude },
      userCoords,
      d.prepMinutes,
    );

    const eligible = d.isAvailable && dietCheck.allowed && allergenCheck.length === 0;
    const warnings: string[] = [];
    if (!d.isAvailable) warnings.push('Currently unavailable');
    if (!dietCheck.allowed && dietCheck.reason) warnings.push(dietCheck.reason);
    if (allergenCheck.length > 0) warnings.push(`Contains restricted allergen(s): ${allergenCheck.join(', ')}`);

    return {
      id: d.id,
      restaurant_id: d.restaurantId,
      name: d.name,
      veg_type: d.vegType,
      jain_friendly: d.jainFriendly,
      spice_level: d.spiceLevel,
      allergens: d.allergens,
      price: d.price,
      prep_minutes: d.prepMinutes,
      eta_minutes: eta.etaMinutes,
      rating: d.rating,
      is_available: d.isAvailable,
      eligible_for_user: eligible,
      safety_warnings: warnings,
    };
  });

  const menu = options?.includeIneligible === false
    ? formattedDishes.filter((d) => d.eligible_for_user)
    : formattedDishes;

  return {
    restaurant: formatRestaurantSummary(restaurant, userCoords, minPrep, { sanitizeDescription: true }),
    user_safety_profile: user
      ? {
          diet: user.diet,
          allergens: userAllergens,
          budget: user.budget,
        }
      : null,
    total_dishes: menu.length,
    eligible_count: formattedDishes.filter((d) => d.eligible_for_user).length,
    menu,
  };
}

export async function searchDishes(params: {
  query?: string;
  city?: string;
  cuisine?: string;
  vegType?: string;
  jainFriendly?: boolean;
  maxPrice?: number;
  spiceLevel?: number;
  maxSpiceLevel?: number;
  excludeAllergens?: string[];
  limit?: number;
}, user?: User | null) {
  const limit = Math.min(Math.max(params.limit ?? 40, 1), 200);
  const where: Prisma.DishWhereInput = { isAvailable: true };

  if (params.query?.trim()) {
    where.name = { contains: params.query.trim(), mode: 'insensitive' };
  }
  if (params.vegType) {
    where.vegType = params.vegType as 'veg' | 'egg' | 'nonveg';
  }
  if (params.jainFriendly) {
    where.jainFriendly = true;
    where.vegType = 'veg';
  }
  if (typeof params.maxPrice === 'number') {
    where.price = { lte: params.maxPrice };
  }
  if (typeof params.spiceLevel === 'number' || typeof params.maxSpiceLevel === 'number') {
    where.spiceLevel = {
      ...(typeof params.spiceLevel === 'number' ? { gte: params.spiceLevel } : {}),
      ...(typeof params.maxSpiceLevel === 'number' ? { lte: params.maxSpiceLevel } : {}),
    };
  }
  if (params.city || params.cuisine) {
    where.restaurant = {
      ...(params.city ? { city: { equals: normalizeCity(params.city), mode: 'insensitive' } } : {}),
      ...(params.cuisine ? { cuisine: { contains: params.cuisine, mode: 'insensitive' } } : {}),
    };
  }

  const dishes = await prisma.dish.findMany({
    where,
    include: { restaurant: true },
    orderBy: [{ rating: 'desc' }, { price: 'asc' }],
    take: limit * 2,
  });

  const excluded = normalizeAllergenList([
    ...(params.excludeAllergens ?? []),
    ...(user?.allergens ?? []),
  ]);
  const userCoords = resolveUserCoords(user, params.city);

  const filtered = dishes
    .filter((d) => {
      if (user && !isDishAllowedForDiet(d, user.diet).allowed) return false;
      if (findAllergenConflicts(d.allergens, excluded).length > 0) return false;
      return true;
    })
    .slice(0, limit)
    .map((d) => {
      const eta = calculateDeliveryEta(
        { latitude: d.restaurant.latitude, longitude: d.restaurant.longitude },
        userCoords,
        d.prepMinutes,
      );
      const availability = checkRestaurantAvailability(d.restaurant, { hoursMode: config.hoursMode });
      return {
        id: d.id,
        restaurant_id: d.restaurantId,
        restaurant_name: d.restaurant.name,
        restaurant_city: d.restaurant.city,
        restaurant_cuisine: d.restaurant.cuisine,
        restaurant_open: availability.open,
        name: d.name,
        veg_type: d.vegType,
        jain_friendly: d.jainFriendly,
        spice_level: d.spiceLevel,
        allergens: d.allergens,
        price: d.price,
        prep_minutes: d.prepMinutes,
        eta_minutes: eta.etaMinutes,
        rating: d.rating,
      };
    });

  return { total: filtered.length, dishes: filtered };
}

export async function getDishById(dishId: string, user?: User | null) {
  const dish = await prisma.dish.findUnique({
    where: { id: dishId.trim().toUpperCase() },
    include: { restaurant: true },
  });
  if (!dish) {
    throw new AppError(404, 'DISH_NOT_FOUND', `Dish "${dishId}" was not found.`);
  }
  const userCoords = resolveUserCoords(user, dish.restaurant.city);
  const eta = calculateDeliveryEta(
    { latitude: dish.restaurant.latitude, longitude: dish.restaurant.longitude },
    userCoords,
    dish.prepMinutes,
  );
  const availability = checkRestaurantAvailability(dish.restaurant, { hoursMode: config.hoursMode });
  return {
    id: dish.id,
    restaurant_id: dish.restaurantId,
    restaurant_name: dish.restaurant.name,
    restaurant_city: dish.restaurant.city,
    restaurant_open: availability.open,
    name: dish.name,
    veg_type: dish.vegType,
    jain_friendly: dish.jainFriendly,
    spice_level: dish.spiceLevel,
    allergens: dish.allergens,
    price: dish.price,
    prep_minutes: dish.prepMinutes,
    eta_minutes: eta.etaMinutes,
    rating: dish.rating,
    is_available: dish.isAvailable,
  };
}
