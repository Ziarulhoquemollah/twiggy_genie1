import crypto from 'node:crypto';
import { Router } from 'express';
import {
  EvalTokenSchema,
  getCityCoordinates,
  isValidDietInput,
  normalizeAllergenList,
  normalizeCity,
  normalizeDiet,
} from '@twiggy/shared';
import { hashPassword, sanitizeUser, signUserJwt } from '../auth/tokens.js';
import { prisma } from '../db.js';
import { AppError } from '../errors.js';

export const evalRouter = Router();

/**
 * MANDATORY EVALUATION TOKEN ENDPOINT (M1):
 * POST /api/eval/token
 * Creates a fresh user on every request with the supplied diet, allergens, city, and budget,
 * and returns a valid Bearer token accepted by both REST and MCP (/mcp) endpoints.
 */
evalRouter.post('/token', async (req, res, next) => {
  try {
    const parsed = EvalTokenSchema.parse(req.body ?? {});
    if (!isValidDietInput(parsed.diet)) {
      throw new AppError(
        400,
        'INVALID_DIET',
        `Unsupported diet "${parsed.diet}". Supported values: veg, jain, eggetarian, nonveg.`,
      );
    }

    const city = normalizeCity(parsed.city) ?? 'Delhi';
    const cityCoords = getCityCoordinates(city);
    const latitude = parsed.latitude ?? cityCoords.latitude;
    const longitude = parsed.longitude ?? cityCoords.longitude;
    const suffix = crypto.randomBytes(6).toString('hex');
    const addressLine = parsed.address ?? `${city}, India`;

    const user = await prisma.user.create({
      data: {
        name: parsed.name ?? `Eval User ${suffix}`,
        email: `eval-${Date.now()}-${suffix}@twiggy.local`,
        passwordHash: await hashPassword(crypto.randomBytes(16).toString('hex')),
        role: 'USER',
        city,
        address: addressLine,
        latitude,
        longitude,
        diet: normalizeDiet(parsed.diet),
        allergens: normalizeAllergenList(parsed.allergens),
        budget: parsed.budget ?? 500,
        isEvalUser: true,
        cart: { create: { version: 1 } },
        addresses: {
          create: {
            label: 'Delivery',
            addressLine,
            city,
            latitude,
            longitude,
            isDefault: true,
          },
        },
      },
    });

    const token = signUserJwt(user);
    res.status(201).json({
      token,
      user: sanitizeUser(user),
    });
  } catch (err) {
    next(err);
  }
});
