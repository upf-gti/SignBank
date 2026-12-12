import type { CookieOptions, Request, Response } from 'express';
import { refreshTokenTtlMs } from './auth.config';

export const REFRESH_COOKIE = 'sb_refresh';

// HttpOnly keeps the refresh token away from page scripts; SameSite=Strict stops
// other sites from using it; the path limits it to the auth endpoints behind /api.
const baseOptions: CookieOptions = {
  httpOnly: true,
  secure: true,
  sameSite: 'strict',
  path: '/api/auth',
};

export function setRefreshCookie(res: Response, token: string): void {
  res.cookie(REFRESH_COOKIE, token, { ...baseOptions, maxAge: refreshTokenTtlMs() });
}

export function clearRefreshCookie(res: Response): void {
  res.clearCookie(REFRESH_COOKIE, baseOptions);
}

export function readRefreshCookie(req: Request): string | undefined {
  const value = req.cookies?.[REFRESH_COOKIE];
  return typeof value === 'string' && value ? value : undefined;
}
