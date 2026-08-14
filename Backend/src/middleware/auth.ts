import crypto from 'node:crypto';
import type { NextFunction, Request, Response } from 'express';
import jwt from 'jsonwebtoken';
import { query } from '../db/pool.js';
import { config } from '../config.js';
import { HttpError } from '../lib/http.js';

export interface AuthUser {
  id: string | null;
  tenantId: string;
  email: string | null;
  role: string;
  authType?: 'jwt' | 'api_key';
  apiKeyId?: string;
  scopes?: string[];
  allowedSessionIds?: string[];
}

declare module 'express-serve-static-core' {
  interface Request {
    user?: AuthUser;
  }
}

export function signToken(user: AuthUser) {
  return jwt.sign(user, config.JWT_SECRET, { expiresIn: '7d' });
}

function hashSecret(secret: string) {
  return crypto.createHash('sha256').update(secret).digest('hex');
}

function getClientIp(req: Request) {
  const forwarded = req.header('x-forwarded-for')?.split(',')[0]?.trim();
  return forwarded || req.ip || req.socket.remoteAddress || '';
}

function ipv4ToNumber(value: string) {
  const parts = value.split('.').map((part) => Number(part));
  if (parts.length !== 4 || parts.some((part) => !Number.isInteger(part) || part < 0 || part > 255)) return null;
  return parts.reduce((sum, part) => (sum << 8) + part, 0) >>> 0;
}

function ipMatchesRestriction(ip: string, restriction: string) {
  const normalizedIp = ip.replace(/^::ffff:/, '');
  if (normalizedIp === restriction) return true;
  const [rangeIp, bitsText] = restriction.split('/');
  if (!rangeIp || !bitsText) return false;
  const bits = Number(bitsText);
  const ipNumber = ipv4ToNumber(normalizedIp);
  const rangeNumber = ipv4ToNumber(rangeIp);
  if (ipNumber === null || rangeNumber === null || !Number.isInteger(bits) || bits < 0 || bits > 32) return false;
  const mask = bits === 0 ? 0 : (0xffffffff << (32 - bits)) >>> 0;
  return (ipNumber & mask) === (rangeNumber & mask);
}

function apiKeyAllowedFromIp(req: Request, restrictions: string[] | null) {
  if (!restrictions?.length) return true;
  const clientIp = getClientIp(req);
  return restrictions.some((restriction) => ipMatchesRestriction(clientIp, restriction));
}

async function authenticateApiKey(req: Request, token: string) {
  const result = await query<{
    id: string;
    tenant_id: string;
    scopes: string[] | null;
    allowed_session_ids: string[] | null;
    ip_restrictions: string[] | null;
  }>(
    `select id, tenant_id, scopes, allowed_session_ids, ip_restrictions
     from api_keys
     where key_hash = $1
       and status = 'active'
       and (expires_at is null or expires_at > now())`,
    [hashSecret(token)],
  );
  const apiKey = result.rows[0];
  if (!apiKey) throw new HttpError(401, 'invalid_api_key');
  if (!apiKeyAllowedFromIp(req, apiKey.ip_restrictions)) throw new HttpError(403, 'api_key_ip_not_allowed');
  req.user = {
    id: null,
    tenantId: apiKey.tenant_id,
    email: null,
    role: 'api_key',
    authType: 'api_key',
    apiKeyId: apiKey.id,
    scopes: apiKey.scopes ?? [],
    allowedSessionIds: apiKey.allowed_session_ids ?? [],
  };
  await query(`update api_keys set last_used_at = now() where id = $1`, [apiKey.id]);
}

export async function requireAuth(req: Request, _res: Response, next: NextFunction) {
  const token = req.header('authorization')?.replace(/^Bearer\s+/i, '');
  if (!token) return next(new HttpError(401, 'missing_token'));
  try {
    if (token.startsWith('rwa_live_')) {
      await authenticateApiKey(req, token);
    } else {
      const decoded = jwt.verify(token, config.JWT_SECRET) as AuthUser;
      if (!decoded.id) throw new HttpError(401, 'invalid_token');
      const activeUser = await query<{ tenant_id: string; email: string; role: string }>(
        `select tenant_id, email, role from users where id = $1 and status = 'active'`,
        [decoded.id],
      );
      const user = activeUser.rows[0];
      if (!user) throw new HttpError(403, 'user_inactive');
      req.user = { ...decoded, tenantId: user.tenant_id, email: user.email, role: user.role, authType: 'jwt' };
    }
    return next();
  } catch (error) {
    if (error instanceof HttpError) return next(error);
    return next(new HttpError(401, token.startsWith('rwa_live_') ? 'invalid_api_key' : 'invalid_token'));
  }
}

export function requireJwtAuth(req: Request, res: Response, next: NextFunction) {
  return void requireAuth(req, res, (error?: unknown) => {
    if (error) return next(error);
    if (req.user?.authType !== 'jwt') return next(new HttpError(403, 'dashboard_token_required'));
    return next();
  });
}

export async function requirePlatformAdmin(req: Request, _res: Response, next: NextFunction) {
  if (req.user?.authType !== 'jwt' || !req.user.id) return next(new HttpError(403, 'platform_admin_required'));
  try {
    const result = await query<{ is_platform_admin: boolean }>(
      `select is_platform_admin from users where id = $1 and status = 'active'`,
      [req.user.id],
    );
    if (result.rows[0]?.is_platform_admin !== true) return next(new HttpError(403, 'platform_admin_required'));
    return next();
  } catch (error) {
    return next(error);
  }
}

export function requireScope(scope: string, sessionIdSelector?: (req: Request) => string | undefined) {
  return (req: Request, _res: Response, next: NextFunction) => {
    if (req.user?.authType !== 'api_key') return next();
    const scopes = req.user.scopes ?? [];
    if (!scopes.includes(scope)) return next(new HttpError(403, 'api_key_scope_not_allowed'));
    const sessionId = sessionIdSelector?.(req);
    if (sessionId) {
      const allowedSessionIds = req.user.allowedSessionIds ?? [];
      if (!allowedSessionIds.includes(sessionId)) return next(new HttpError(403, 'api_key_session_not_allowed'));
    }
    return next();
  }
}
