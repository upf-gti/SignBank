// src/auth/auth.module.ts
import { Module } from '@nestjs/common';
import { JwtModule } from '@nestjs/jwt';
import { PassportModule } from '@nestjs/passport';
import { AuthService } from './auth.service';
import { AuthController } from './auth.controller';
import { JwtStrategy } from './strategy/jwt.strategy';
import { JwtGuard } from './guard/jwt.guard';
import { PrismaModule } from '../prisma/prisma.module';
import { UserRepository } from '../repositories/user.repository';
import { ThrottlerModule } from '@nestjs/throttler';
import { SessionsService } from './sessions.service';
import { MediaCookieGuard } from './guard/media-cookie.guard';
import { LoginAttemptsService } from './login-attempts.service';
import { accessTokenTtl, jwtSecret } from './auth.config';

@Module({
  imports: [
    PassportModule.register({ 
      defaultStrategy: 'jwt',
      session: false 
    }),
    JwtModule.registerAsync({
      useFactory: () => ({
        secret: jwtSecret(),
        signOptions: { expiresIn: accessTokenTtl() },
      }),
    }),
    ThrottlerModule.forRoot([{ name: 'auth', ttl: 60_000, limit: 10 }]),
    PrismaModule,
  ],
  providers: [AuthService, JwtStrategy, JwtGuard, UserRepository, SessionsService, LoginAttemptsService, MediaCookieGuard],
  controllers: [AuthController],
  exports: [JwtGuard, JwtStrategy, PassportModule, JwtModule, SessionsService, AuthService, MediaCookieGuard],
})
export class AuthModule {}
