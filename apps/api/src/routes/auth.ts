import { Router } from 'express';
import {
  AddressSchema,
  LoginSchema,
  ProfileUpdateSchema,
  RegisterSchema,
  getCityCoordinates,
  normalizeAllergenList,
  normalizeCity,
  normalizeDiet,
} from '@twiggy/shared';
import {
  generateOpaqueMcpToken,
  hashPassword,
  sanitizeUser,
  signUserJwt,
  verifyPassword,
} from '../auth/tokens.js';
import { prisma } from '../db.js';
import { AppError } from '../errors.js';
import { requireAuth } from '../middleware/auth.js';
import { getUserPreferences } from '../services/preferenceService.js';

export const authRouter = Router();

authRouter.post('/register', async (req, res, next) => {
  try {
    const parsed = RegisterSchema.parse(req.body);
    const email = parsed.email.toLowerCase();
    const existing = await prisma.user.findUnique({ where: { email } });
    if (existing) {
      throw new AppError(409, 'EMAIL_EXISTS', 'An account with this email already exists.');
    }

    const city = normalizeCity(parsed.city ?? 'Bengaluru') ?? 'Bengaluru';
    const cityCoords = getCityCoordinates(city);
    const lat = parsed.latitude ?? cityCoords.latitude;
    const lng = parsed.longitude ?? cityCoords.longitude;
    const addressLine = parsed.address ?? `${city}, India`;

    const user = await prisma.user.create({
      data: {
        name: parsed.name,
        email,
        passwordHash: await hashPassword(parsed.password),
        city,
        address: addressLine,
        latitude: lat,
        longitude: lng,
        diet: normalizeDiet(parsed.diet ?? 'veg'),
        allergens: normalizeAllergenList(parsed.allergens),
        budget: parsed.budget ?? 500,
        cart: { create: { version: 1 } },
        addresses: {
          create: {
            label: 'Home',
            addressLine,
            city,
            latitude: lat,
            longitude: lng,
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

authRouter.post('/login', async (req, res, next) => {
  try {
    const parsed = LoginSchema.parse(req.body);
    const user = await prisma.user.findUnique({
      where: { email: parsed.email.toLowerCase() },
    });
    if (!user || !(await verifyPassword(parsed.password, user.passwordHash))) {
      throw new AppError(401, 'INVALID_CREDENTIALS', 'Invalid email or password.');
    }
    const token = signUserJwt(user);
    res.json({
      token,
      user: sanitizeUser(user),
    });
  } catch (err) {
    next(err);
  }
});

authRouter.get('/me', requireAuth, async (req, res, next) => {
  try {
    const user = req.user!;
    const [addresses, preferences] = await Promise.all([
      prisma.address.findMany({
        where: { userId: user.id },
        orderBy: [{ isDefault: 'desc' }, { createdAt: 'desc' }],
      }),
      getUserPreferences(user),
    ]);
    res.json({
      user: sanitizeUser(user),
      addresses,
      preferences,
    });
  } catch (err) {
    next(err);
  }
});

authRouter.put('/profile', requireAuth, async (req, res, next) => {
  try {
    const parsed = ProfileUpdateSchema.parse(req.body);
    const current = req.user!;
    const nextCity = parsed.city ? normalizeCity(parsed.city) ?? parsed.city : current.city;
    const coords =
      parsed.latitude !== undefined && parsed.longitude !== undefined
        ? { latitude: parsed.latitude, longitude: parsed.longitude }
        : parsed.city && normalizeCity(parsed.city) !== normalizeCity(current.city)
          ? getCityCoordinates(nextCity)
          : { latitude: current.latitude, longitude: current.longitude };

    const updated = await prisma.user.update({
      where: { id: current.id },
      data: {
        ...(parsed.name !== undefined ? { name: parsed.name } : {}),
        city: nextCity,
        ...(parsed.address !== undefined ? { address: parsed.address } : {}),
        latitude: coords.latitude,
        longitude: coords.longitude,
        ...(parsed.diet !== undefined ? { diet: normalizeDiet(parsed.diet) } : {}),
        ...(parsed.allergens !== undefined ? { allergens: normalizeAllergenList(parsed.allergens) } : {}),
        ...(parsed.budget !== undefined ? { budget: parsed.budget } : {}),
      },
    });

    res.json({ user: sanitizeUser(updated) });
  } catch (err) {
    next(err);
  }
});

// Address management
authRouter.get('/addresses', requireAuth, async (req, res, next) => {
  try {
    const addresses = await prisma.address.findMany({
      where: { userId: req.user!.id },
      orderBy: [{ isDefault: 'desc' }, { createdAt: 'desc' }],
    });
    res.json({ addresses });
  } catch (err) {
    next(err);
  }
});

authRouter.post('/addresses', requireAuth, async (req, res, next) => {
  try {
    const parsed = AddressSchema.parse(req.body);
    const city = normalizeCity(parsed.city) ?? parsed.city;
    const fallbackCoords = getCityCoordinates(city);
    const latitude = parsed.latitude ?? fallbackCoords.latitude;
    const longitude = parsed.longitude ?? fallbackCoords.longitude;

    const address = await prisma.$transaction(async (tx) => {
      if (parsed.isDefault) {
        await tx.address.updateMany({
          where: { userId: req.user!.id },
          data: { isDefault: false },
        });
        await tx.user.update({
          where: { id: req.user!.id },
          data: { address: parsed.addressLine, city, latitude, longitude },
        });
      }
      return tx.address.create({
        data: {
          userId: req.user!.id,
          label: parsed.label,
          addressLine: parsed.addressLine,
          city,
          latitude,
          longitude,
          isDefault: Boolean(parsed.isDefault),
        },
      });
    });

    res.status(201).json({ address });
  } catch (err) {
    next(err);
  }
});

authRouter.put('/addresses/:id/default', requireAuth, async (req, res, next) => {
  try {
    const addr = await prisma.address.findFirst({
      where: { id: req.params.id, userId: req.user!.id },
    });
    if (!addr) {
      throw new AppError(404, 'ADDRESS_NOT_FOUND', 'Address not found.');
    }

    await prisma.$transaction([
      prisma.address.updateMany({ where: { userId: req.user!.id }, data: { isDefault: false } }),
      prisma.address.update({ where: { id: addr.id }, data: { isDefault: true } }),
      prisma.user.update({
        where: { id: req.user!.id },
        data: {
          address: addr.addressLine,
          city: addr.city,
          latitude: addr.latitude,
          longitude: addr.longitude,
        },
      }),
    ]);

    res.json({ address: { ...addr, isDefault: true } });
  } catch (err) {
    next(err);
  }
});

authRouter.delete('/addresses/:id', requireAuth, async (req, res, next) => {
  try {
    const deleted = await prisma.address.deleteMany({
      where: { id: req.params.id, userId: req.user!.id },
    });
    if (deleted.count === 0) {
      throw new AppError(404, 'ADDRESS_NOT_FOUND', 'Address not found.');
    }
    res.json({ deleted: true });
  } catch (err) {
    next(err);
  }
});

// Per-user MCP Bearer Token management
authRouter.get('/mcp-tokens', requireAuth, async (req, res, next) => {
  try {
    const tokens = await prisma.apiToken.findMany({
      where: { userId: req.user!.id, revokedAt: null },
      select: { id: true, name: true, prefix: true, lastUsedAt: true, expiresAt: true, createdAt: true },
      orderBy: { createdAt: 'desc' },
    });
    res.json({ tokens });
  } catch (err) {
    next(err);
  }
});

authRouter.post('/mcp-tokens', requireAuth, async (req, res, next) => {
  try {
    const name = typeof req.body?.name === 'string' && req.body.name.trim()
      ? req.body.name.trim().slice(0, 60)
      : 'MCP Client Token';
    const { raw, prefix, hash } = generateOpaqueMcpToken();
    const record = await prisma.apiToken.create({
      data: {
        userId: req.user!.id,
        name,
        prefix,
        tokenHash: hash,
      },
      select: { id: true, name: true, prefix: true, createdAt: true },
    });
    res.status(201).json({ token: raw, meta: record });
  } catch (err) {
    next(err);
  }
});

authRouter.delete('/mcp-tokens/:id', requireAuth, async (req, res, next) => {
  try {
    const updated = await prisma.apiToken.updateMany({
      where: { id: req.params.id, userId: req.user!.id, revokedAt: null },
      data: { revokedAt: new Date() },
    });
    if (updated.count === 0) {
      throw new AppError(404, 'TOKEN_NOT_FOUND', 'Token not found or already revoked.');
    }
    res.json({ revoked: true });
  } catch (err) {
    next(err);
  }
});
