// src/auth/auth.service.ts
import { HttpException, HttpStatus, Injectable, Logger, UnauthorizedException } from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import * as argon2 from 'argon2';
import { User } from '@prisma/client';
import { UserRepository } from '../repositories/user.repository';
import { SessionsService } from './sessions.service';
import { LoginAttemptsService } from './login-attempts.service';

export interface AccessTokenPayload {
  sub: string;
  email: string;
  role: string;
  ver: number;
}

interface MediaTokenPayload {
  sub: string;
  ver: number;
  typ: 'media';
}

// Long enough for a viewing session; every login and refresh issues a new one.
const MEDIA_TOKEN_TTL = '12h';

@Injectable()
export class AuthService {
  private readonly logger = new Logger(AuthService.name);

  constructor(
    private readonly users: UserRepository,
    private readonly jwtService: JwtService,
    private readonly sessions: SessionsService,
    private readonly loginAttempts: LoginAttemptsService,
  ) {}

  async validateUser(email: string, password: string): Promise<User | null> {
    if (!email?.trim() || password == null || password === '') {
      return null;
    }

    if (this.loginAttempts.isLocked(email)) {
      this.logger.warn('login blocked after too many failed attempts');
      throw new HttpException('Too many failed login attempts, try again later', HttpStatus.TOO_MANY_REQUESTS);
    }

    const user = await this.users.findByEmail(email.trim());
    let isPasswordValid = false;
    if (user?.password) {
      try {
        isPasswordValid = await argon2.verify(user.password, password);
      } catch {
        isPasswordValid = false;
      }
    }

    // Deactivated accounts fail like a wrong password, without revealing that they exist.
    if (!user || !isPasswordValid || !user.active) {
      this.loginAttempts.recordFailure(email);
      this.logger.warn('login failed');
      return null;
    }

    this.loginAttempts.reset(email);
    return user;
  }

  async login(user: User) {
    return {
      access_token: this.signAccessToken(user),
      refresh_token: await this.sessions.create(user.id),
      media_token: this.signMediaToken(user),
      user: this.publicUser(user),
    };
  }

  async getProfile(userId: string) {
    const user = await this.users.findById(userId);
    if (!user) throw new UnauthorizedException('User not found');
    const { password: _, accessToken: __, refreshToken: ___, tokenVersion: ____, ...profile } = user;
    return profile;
  }

  async refreshTokens(refreshToken: string) {
    if (!refreshToken || typeof refreshToken !== 'string' || refreshToken.length !== 80) {
      throw new UnauthorizedException('Invalid refresh token format');
    }

    const { userId, token } = await this.sessions.rotate(refreshToken);
    const user = await this.users.findById(userId);
    if (!user?.active) {
      throw new UnauthorizedException('Invalid refresh token');
    }

    return {
      access_token: this.signAccessToken(user),
      refresh_token: token,
      media_token: this.signMediaToken(user),
      user: this.publicUser(user),
    };
  }

  /** True when the media cookie belongs to a user whose sessions were not revoked since it was issued. */
  async isValidMediaToken(token: string | undefined): Promise<boolean> {
    if (!token) return false;
    let payload: MediaTokenPayload;
    try {
      payload = this.jwtService.verify<MediaTokenPayload>(token);
    } catch {
      return false;
    }
    if (payload.typ !== 'media' || !payload.sub) return false;

    const user = await this.users.findById(payload.sub);
    return !!user?.active && user.tokenVersion === payload.ver;
  }

  async logout(refreshToken?: string) {
    if (refreshToken) {
      await this.sessions.revoke(refreshToken);
    }
    return { message: 'Logged out successfully' };
  }

  private publicUser(user: User) {
    return { id: user.id, username: user.username, email: user.email, role: user.role };
  }

  private signMediaToken(user: User): string {
    const payload: MediaTokenPayload = { sub: user.id, ver: user.tokenVersion, typ: 'media' };
    return this.jwtService.sign(payload, { expiresIn: MEDIA_TOKEN_TTL });
  }

  private signAccessToken(user: User): string {
    const payload: AccessTokenPayload = {
      sub: user.id,
      email: user.email,
      role: user.role,
      ver: user.tokenVersion,
    };
    return this.jwtService.sign(payload);
  }
}
