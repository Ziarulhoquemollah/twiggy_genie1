import crypto from 'node:crypto';
import bcrypt from 'bcryptjs';
import jwt from 'jsonwebtoken';
import type { User } from '@prisma/client';
import { config } from '../config.js';
import { prisma } from '../db.js';
import { AppError } from '../errors.js';

export interface AuthTokenPayload {
  sub: string;
  email: string;
  role: 'USER' | 'ADMIN';
  jti: string;
}

export async function hashPassword(password: string): Promise<string> {
  return bcrypt.hash(password, 12);
}

export async function verifyPassword(password: string, hash: string): Promise<boolean> {
  return bcrypt.compare(password, hash);
}

export function signUserJwt(user: Pick<User, 'id' | 'email' | 'role'>): string {
  const payload: AuthTokenPayload = {
    sub: user.id,
    email: user.email,
    role: user.role,
    jti: crypto.randomBytes(12).toString('hex'),
  };
  return jwt.sign(payload, config.jwtSecret, {
    expiresIn: config.jwtExpiresIn as jwt.SignOptions['expiresIn'],
  });
}

export function hashApiToken(rawToken: string): string {
  return crypto.createHash('sha256').update(rawToken).digest('hex');
}

export function generateOpaqueMcpToken(): { raw: string; prefix: string; hash: string } {
  const secret = crypto.randomBytes(24).toString('base64url');
  const raw = `twg_${secret}`;
  return {
    raw,
    prefix: raw.slice(0, 10),
    hash: hashApiToken(raw),
  };
}

export function sanitizeUser(user: User) {
  return {
    id: user.id,
    name: user.name,
    email: user.email,
    role: user.role,
    city: user.city,
    address: user.address,
    latitude: user.latitude,
    longitude: user.longitude,
    diet: user.diet,
    allergens: user.allergens,
    budget: user.budget,
    isEvalUser: user.isEvalUser,
    createdAt: user.createdAt,
  };
}

/**
 * Resolves either a signed JWT or a revocable per-user MCP bearer token (`twg_...`)
 * into the authenticated User record from PostgreSQL.
 */
export async function resolveBearerUser(rawToken: string): Promise<User> {
  const token = rawToken.trim();
  if (!token) {
    throw new AppError(401, 'UNAUTHORIZED', 'Missing bearer token.');
  }

  if (token.startsWith('twg_')) {
    const tokenHash = hashApiToken(token);
    const apiToken = await prisma.apiToken.findUnique({
      where: { tokenHash },
      include: { user: true },
    });
    if (!apiToken || apiToken.revokedAt) {
      throw new AppError(401, 'INVALID_TOKEN', 'MCP bearer token is invalid or revoked.');
    }
    if (apiToken.expiresAt && apiToken.expiresAt.getTime() < Date.now()) {
      throw new AppError(401, 'TOKEN_EXPIRED', 'MCP bearer token has expired.');
    }
    prisma.apiToken
      .update({ where: { id: apiToken.id }, data: { lastUsedAt: new Date() } })
      .catch(() => undefined);
    return apiToken.user;
  }

  let payload: AuthTokenPayload;
  try {
    payload = jwt.verify(token, config.jwtSecret) as AuthTokenPayload;
  } catch {
    throw new AppError(401, 'INVALID_TOKEN', 'Authentication token is invalid or expired.');
  }

  const user = await prisma.user.findUnique({ where: { id: payload.sub } });
  if (!user) {
    throw new AppError(401, 'USER_NOT_FOUND', 'Authenticated user no longer exists.');
  }
  return user;
}
