// src/auth/strategy/jwt.strategy.ts
import { Injectable, UnauthorizedException } from '@nestjs/common';
import { PassportStrategy } from '@nestjs/passport';
import { ExtractJwt, Strategy } from 'passport-jwt';
import { PrismaService } from '../../prisma/prisma.service';
import { jwtSecret } from '../auth.config';
import type { AccessTokenPayload } from '../auth.service';

@Injectable()
export class JwtStrategy extends PassportStrategy(Strategy, 'jwt') {
  constructor(private readonly prisma: PrismaService) {
    super({
      jwtFromRequest: ExtractJwt.fromAuthHeaderAsBearerToken(),
      secretOrKey: jwtSecret(),
    });
  }

  async validate(payload: AccessTokenPayload & { typ?: string }) {
    // Media cookies are signed with the same secret but must never work as API tokens.
    if (!payload?.sub || payload.typ !== undefined) {
      throw new UnauthorizedException('Invalid token payload');
    }

    const user = await this.prisma.user.findUnique({
      where: { id: payload.sub },
    });

    // A bumped tokenVersion (password or role change, forced logout) invalidates older tokens.
    if (!user?.active || user.tokenVersion !== payload.ver) {
      throw new UnauthorizedException('Session is no longer valid');
    }

    const { password, accessToken, refreshToken, ...userWithoutSecrets } = user;
    return {
      ...userWithoutSecrets,
      userId: userWithoutSecrets.id,
    };
  }
}
