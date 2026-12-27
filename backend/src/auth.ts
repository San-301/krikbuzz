import { randomUUID } from 'node:crypto';
import bcrypt from 'bcryptjs';
import jwt from 'jsonwebtoken';
import type { NextFunction, Request, RequestHandler, Response } from 'express';
import type { Role, UserPublic } from '../../shared/types';
import { userPublic } from './db';
import { HttpError } from './http';
import type { DataStore } from './storage';

export interface TokenPayload {
  sub: string;
  role: Role;
}

export async function hashPassword(password: string): Promise<string> {
  return bcrypt.hash(password, 10);
}

export async function verifyPassword(password: string, hash: string): Promise<boolean> {
  return bcrypt.compare(password, hash);
}

export function signToken(user: UserPublic, secret: string): string {
  return jwt.sign({ sub: user.id, role: user.role } satisfies TokenPayload, secret, { expiresIn: '7d' });
}

export function newUserId(): string {
  return randomUUID();
}

function extractBearer(req: Request): string | null {
  const header = req.headers.authorization;
  if (!header) return null;
  const [scheme, token] = header.split(' ');
  if (!scheme || scheme.toLowerCase() !== 'bearer' || !token) return null;
  return token.trim();
}

export function createRequireAuth(store: DataStore, secret: string) {
  return function requireAuth(req: Request, _res: Response, next: NextFunction): void {
    const token = extractBearer(req);
    if (!token) {
      next(new HttpError(401, 'Sign in required', 'UNAUTHORIZED'));
      return;
    }
    let userId: string;
    try {
      const payload = jwt.verify(token, secret) as jwt.JwtPayload & Partial<TokenPayload>;
      if (!payload.sub || typeof payload.sub !== 'string') {
        next(new HttpError(401, 'Invalid or expired token', 'UNAUTHORIZED'));
        return;
      }
      userId = payload.sub;
    } catch {
      next(new HttpError(401, 'Invalid or expired token', 'UNAUTHORIZED'));
      return;
    }
    // Load the user on every request and always use the stored role, never a client claim.
    void (async () => {
      try {
        const row = await store.getUserById(userId);
        if (!row) {
          next(new HttpError(401, 'Invalid or expired token', 'UNAUTHORIZED'));
          return;
        }
        req.user = userPublic(row);
        next();
      } catch (err) {
        next(err);
      }
    })();
  };
}

export function requireAdmin(req: Request, _res: Response, next: NextFunction): void {
  if (!req.user) {
    next(new HttpError(401, 'Sign in required', 'UNAUTHORIZED'));
    return;
  }
  if (req.user.role !== 'admin') {
    next(new HttpError(403, 'Admin role required', 'FORBIDDEN'));
    return;
  }
  next();
}

export type AuthMiddleware = RequestHandler;
