import type { Request, Response } from 'express';

export const MEDIA_COOKIE = 'sb_media';

// <video> and nginx auth_request cannot send a Bearer header, so media access is
// authorised with its own HttpOnly cookie, sent to every path of the site.
const baseOptions = {
  httpOnly: true,
  secure: true,
  sameSite: 'strict' as const,
  path: '/',
};

export function setMediaCookie(res: Response, token: string): void {
  res.cookie(MEDIA_COOKIE, token, { ...baseOptions, maxAge: 12 * 60 * 60 * 1000 });
}

export function clearMediaCookie(res: Response): void {
  res.clearCookie(MEDIA_COOKIE, baseOptions);
}

export function readMediaCookie(req: Request): string | undefined {
  const value = req.cookies?.[MEDIA_COOKIE];
  return typeof value === 'string' && value ? value : undefined;
}
