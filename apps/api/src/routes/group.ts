import crypto from 'node:crypto';
import { Router } from 'express';
import { z } from 'zod';
import { prisma } from '../db.js';
import { AppError } from '../errors.js';
import { requireAuth } from '../middleware/auth.js';

export const groupRouter = Router();

/**
 * Bonus feature: Group ordering through a shared link.
 */
groupRouter.post('/', requireAuth, async (req, res, next) => {
  try {
    const schema = z.object({
      title: z.string().trim().min(2).max(80).default('Team Lunch Order'),
      restaurantId: z.string().optional(),
    });
    const parsed = schema.parse(req.body ?? {});
    const code = crypto.randomBytes(4).toString('hex').toUpperCase();
    const group = await prisma.groupOrder.create({
      data: {
        code,
        ownerId: req.user!.id,
        title: parsed.title,
        restaurantId: parsed.restaurantId?.toUpperCase() ?? null,
      },
      include: { items: true },
    });
    res.status(201).json({ group });
  } catch (err) {
    next(err);
  }
});

groupRouter.get('/:code', async (req, res, next) => {
  try {
    const group = await prisma.groupOrder.findUnique({
      where: { code: req.params.code.toUpperCase() },
      include: {
        items: { orderBy: { createdAt: 'asc' } },
        owner: { select: { name: true, city: true } },
      },
    });
    if (!group) {
      throw new AppError(404, 'GROUP_NOT_FOUND', 'Group order link not found.');
    }
    const subtotal = group.items.reduce((sum, i) => sum + i.unitPrice * i.quantity, 0);
    res.json({ group, subtotal });
  } catch (err) {
    next(err);
  }
});

groupRouter.post('/:code/join', async (req, res, next) => {
  try {
    const schema = z.object({
      guestName: z.string().trim().min(1).max(60),
      dishId: z.string().trim().min(1),
      quantity: z.number().int().min(1).max(10).default(1),
    });
    const parsed = schema.parse(req.body);
    const group = await prisma.groupOrder.findUnique({
      where: { code: req.params.code.toUpperCase() },
    });
    if (!group || !group.isOpen) {
      throw new AppError(404, 'GROUP_CLOSED', 'Group order is closed or does not exist.');
    }

    const dish = await prisma.dish.findUnique({ where: { id: parsed.dishId.toUpperCase() } });
    if (!dish) {
      throw new AppError(404, 'DISH_NOT_FOUND', 'Dish not found.');
    }

    const item = await prisma.groupOrderItem.create({
      data: {
        groupOrderId: group.id,
        guestName: parsed.guestName,
        dishId: dish.id,
        dishName: dish.name,
        quantity: parsed.quantity,
        unitPrice: dish.price,
      },
    });

    res.status(201).json({ item });
  } catch (err) {
    next(err);
  }
});
