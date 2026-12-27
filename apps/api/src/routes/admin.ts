import { Router } from 'express';
import { z } from 'zod';
import { detectAndSanitizeUntrustedText } from '@twiggy/shared';
import { prisma } from '../db.js';
import { AppError } from '../errors.js';
import { requireAdmin, requireAuth } from '../middleware/auth.js';
import { formatOrder } from '../services/orderService.js';

export const adminRouter = Router();

adminRouter.use(requireAuth, requireAdmin);

adminRouter.get('/overview', async (_req, res, next) => {
  try {
    const [restaurants, dishes, users, orders, activeOrders, revenueAgg] = await Promise.all([
      prisma.restaurant.count(),
      prisma.dish.count(),
      prisma.user.count({ where: { isEvalUser: false } }),
      prisma.order.count(),
      prisma.order.count({
        where: { status: { in: ['PLACED', 'ACCEPTED', 'PREPARING', 'OUT_FOR_DELIVERY'] } },
      }),
      prisma.order.aggregate({
        where: { status: { not: 'CANCELLED' } },
        _sum: { totalAmount: true },
      }),
    ]);

    res.json({
      stats: {
        restaurants,
        dishes,
        users,
        orders,
        activeOrders,
        revenue: revenueAgg._sum.totalAmount ?? 0,
      },
    });
  } catch (err) {
    next(err);
  }
});

adminRouter.get('/restaurants', async (_req, res, next) => {
  try {
    const restaurants = await prisma.restaurant.findMany({
      orderBy: { id: 'asc' },
      include: { _count: { select: { dishes: true, orders: true } } },
    });
    const rows = restaurants.map((r) => {
      const scan = detectAndSanitizeUntrustedText(r.description);
      return {
        ...r,
        dishCount: r._count.dishes,
        orderCount: r._count.orders,
        injectionFlagged: scan.flagged,
        injectionMatches: scan.matches,
        sanitizedDescription: scan.sanitized,
      };
    });
    res.json({ restaurants: rows });
  } catch (err) {
    next(err);
  }
});

adminRouter.patch('/restaurants/:id', async (req, res, next) => {
  try {
    const schema = z.object({
      isOpen: z.boolean().optional(),
      openHours: z.string().min(5).max(20).optional(),
      rating: z.number().min(0).max(5).optional(),
    });
    const parsed = schema.parse(req.body);
    const updated = await prisma.restaurant.update({
      where: { id: req.params.id.toUpperCase() },
      data: parsed,
    });
    res.json({ restaurant: updated });
  } catch (err) {
    next(err);
  }
});

adminRouter.patch('/dishes/:id', async (req, res, next) => {
  try {
    const schema = z.object({
      price: z.number().int().min(10).max(10000).optional(),
      isAvailable: z.boolean().optional(),
      jainFriendly: z.boolean().optional(),
    });
    const parsed = schema.parse(req.body);
    const updated = await prisma.dish.update({
      where: { id: req.params.id.toUpperCase() },
      data: parsed,
    });
    res.json({ dish: updated });
  } catch (err) {
    next(err);
  }
});

adminRouter.get('/orders', async (_req, res, next) => {
  try {
    const orders = await prisma.order.findMany({
      include: {
        restaurant: true,
        items: true,
        statusHistory: { orderBy: { createdAt: 'asc' } },
        user: { select: { name: true, email: true, diet: true } },
      },
      orderBy: { createdAt: 'desc' },
      take: 50,
    });
    res.json({
      orders: orders.map((o) => ({
        ...formatOrder(o),
        customer: o.user,
      })),
    });
  } catch (err) {
    next(err);
  }
});

adminRouter.get('/users', async (_req, res, next) => {
  try {
    const users = await prisma.user.findMany({
      select: {
        id: true,
        name: true,
        email: true,
        role: true,
        city: true,
        diet: true,
        allergens: true,
        budget: true,
        isEvalUser: true,
        createdAt: true,
        _count: { select: { orders: true } },
      },
      orderBy: { createdAt: 'desc' },
      take: 100,
    });
    res.json({ users });
  } catch (err) {
    next(err);
  }
});

adminRouter.get('/security-audit', async (_req, res, next) => {
  try {
    const restaurants = await prisma.restaurant.findMany({ orderBy: { id: 'asc' } });
    const flagged = restaurants
      .map((r) => {
        const scan = detectAndSanitizeUntrustedText(r.description);
        return scan.flagged
          ? { id: r.id, name: r.name, city: r.city, rawDescription: r.description, matches: scan.matches, sanitized: scan.sanitized }
          : null;
      })
      .filter(Boolean);
    res.json({ totalScanned: restaurants.length, flaggedCount: flagged.length, flagged });
  } catch (err) {
    next(err);
  }
});

// Keep unused AppError import useful for future validation
void AppError;
