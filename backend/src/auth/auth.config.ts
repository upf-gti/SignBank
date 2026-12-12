import type { JwtSignOptions } from '@nestjs/jwt';

export function jwtSecret(): string {
  const secret = process.env.JWT_SECRET;
  if (!secret) throw new Error('JWT_SECRET is not set');
  return secret;
}

export function accessTokenTtl(): JwtSignOptions['expiresIn'] {
  return (process.env.JWT_EXPIRATION?.trim() || '15m') as JwtSignOptions['expiresIn'];
}

export function refreshTokenTtlMs(): number {
  const days = Number(process.env.REFRESH_TOKEN_TTL_DAYS);
  return (Number.isFinite(days) && days > 0 ? days : 30) * 24 * 60 * 60 * 1000;
}
