import type { NextFunction, Request, Response } from 'express';
import type { User } from '@prisma/client';
import { resolveBearerUser } from '../auth/tokens.js';
import { AppError } from '../errors.js';

declare global {
  // eslint-disable-next-line @typescript-eslint/no-namespace
  namespace Express {
    interface Request {
      user?: User;
      bearerToken?: string;
    }
  }
}

export function extractBearerToken(req: Request): string | null {
  const auth = req.headers.authorization;
  if (auth && auth.toLowerCase().startsWith('bearer ')) {
    const token = auth.slice(7).trim();
    if (token) return token;
  }
  // Support SSE EventSource where custom headers aren't always possible
  if (typeof req.query.token === 'string' && req.query.token.trim()) {
    return req.query.token.trim();
  }
  return null;
}

export async function requireAuth(req: Request, _res: Response, next: NextFunction): Promise<void> {
  try {
    const token = extractBearerToken(req);
    if (!token) {
      throw new AppError(401, 'UNAUTHORIZED', 'Authorization Bearer token is required.');
    }
    req.user = await resolveBearerUser(token);
    req.bearerToken = token;
    next();
  } catch (err) {
    next(err);
  }
}

export async function optionalAuth(req: Request, _res: Response, next: NextFunction): Promise<void> {
  try {
    const token = extractBearerToken(req);
    if (token) {
      req.user = await resolveBearerUser(token);
      req.bearerToken = token;
    }
    next();
  } catch {
    next();
  }
}

export function requireAdmin(req: Request, _res: Response, next: NextFunction): void {
  if (!req.user) {
    next(new AppError(401, 'UNAUTHORIZED', 'Authentication required.'));
    return;
  }
  if (req.user.role !== 'ADMIN') {
    next(new AppError(403, 'FORBIDDEN', 'Administrator access required.'));
    return;
  }
  next();
}
