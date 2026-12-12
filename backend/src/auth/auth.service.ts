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

    if (!user || !isPasswordValid) {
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
      user: {
        id: user.id,
        username: user.username,
        email: user.email,
        role: user.role,
      },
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
    if (!user) {
      throw new UnauthorizedException('Invalid refresh token');
    }

    return {
      access_token: this.signAccessToken(user),
      refresh_token: token,
    };
  }

  /** Ends the given session, or every session of the user when no token is sent. */
  async logout(userId: string, refreshToken?: string) {
    if (refreshToken) {
      await this.sessions.revoke(refreshToken);
    } else {
      await this.sessions.revokeAll(userId);
    }
    return { message: 'Logged out successfully' };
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
