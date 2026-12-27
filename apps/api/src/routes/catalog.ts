import { Router } from 'express';
import { getTimeOfDayRecommendation, normalizeAllergenList } from '@twiggy/shared';
import { optionalAuth } from '../middleware/auth.js';
import {
  getDishById,
  getRestaurantById,
  getRestaurantMenu,
  searchDishes,
  searchRestaurants,
} from '../services/catalogService.js';

export const catalogRouter = Router();

catalogRouter.get('/restaurants', optionalAuth, async (req, res, next) => {
  try {
    const q = req.query;
    const num = (v: unknown) => (v !== undefined && v !== '' ? Number(v) : undefined);
    const bool = (v: unknown) => (v === 'true' ? true : v === 'false' ? false : undefined);
    const vegFilter = q.veg === 'true' ? 'veg' : undefined;

    const result = await searchRestaurants(
      {
        city: typeof q.city === 'string' ? q.city : undefined,
        cuisine: typeof q.cuisine === 'string' ? q.cuisine : undefined,
        query: typeof q.q === 'string' ? q.q : typeof q.query === 'string' ? q.query : undefined,
        diet: typeof q.diet === 'string' ? q.diet : vegFilter,
        budget: num(q.max_price ?? q.price ?? q.budget),
        minRating: num(q.min_rating ?? q.rating),
        maxEta: num(q.max_eta ?? q.eta),
        spiceLevel: num(q.spice_level),
        maxSpiceLevel: num(q.max_spice_level),
        includeClosed: bool(q.include_closed) ?? true,
        openOnly: bool(q.is_open) ?? bool(q.open_only) ?? false,
        limit: num(q.limit) ?? 60,
      },
      req.user,
    );

    res.json(result);
  } catch (err) {
    next(err);
  }
});

catalogRouter.get('/restaurants/:id', optionalAuth, async (req, res, next) => {
  try {
    const restaurant = await getRestaurantById(req.params.id, req.user);
    res.json({ restaurant });
  } catch (err) {
    next(err);
  }
});

catalogRouter.get('/restaurants/:id/menu', optionalAuth, async (req, res, next) => {
  try {
    const includeIneligible = req.query.include_ineligible !== 'false';
    const menu = await getRestaurantMenu(req.params.id, req.user, { includeIneligible });
    res.json(menu);
  } catch (err) {
    next(err);
  }
});

catalogRouter.get('/dishes', optionalAuth, async (req, res, next) => {
  try {
    const q = req.query;
    const num = (v: unknown) => (v !== undefined && v !== '' ? Number(v) : undefined);
    const excludeRaw = typeof q.exclude_allergens === 'string' ? q.exclude_allergens.split(',') : [];

    const result = await searchDishes(
      {
        query: typeof q.q === 'string' ? q.q : undefined,
        city: typeof q.city === 'string' ? q.city : undefined,
        cuisine: typeof q.cuisine === 'string' ? q.cuisine : undefined,
        vegType: typeof q.veg_type === 'string' ? q.veg_type : undefined,
        jainFriendly: q.jain_friendly === 'true',
        maxPrice: num(q.max_price ?? q.price),
        spiceLevel: num(q.spice_level),
        maxSpiceLevel: num(q.max_spice_level),
        excludeAllergens: normalizeAllergenList(excludeRaw),
        limit: num(q.limit) ?? 40,
      },
      req.user,
    );

    res.json(result);
  } catch (err) {
    next(err);
  }
});

catalogRouter.get('/dishes/:id', optionalAuth, async (req, res, next) => {
  try {
    const dish = await getDishById(req.params.id, req.user);
    res.json({ dish });
  } catch (err) {
    next(err);
  }
});

catalogRouter.get('/recommendations/time-of-day', optionalAuth, async (req, res, next) => {
  try {
    const slot = getTimeOfDayRecommendation();
    const city = typeof req.query.city === 'string' ? req.query.city : req.user?.city;
    const dishes = await searchDishes(
      {
        city,
        cuisine: slot.preferredCuisines[0],
        limit: 8,
      },
      req.user,
    );
    res.json({ slot, dishes: dishes.dishes });
  } catch (err) {
    next(err);
  }
});
