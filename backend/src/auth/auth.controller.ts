// src/auth/auth.controller.ts
import {
  Body,
  Controller,
  Post,
  Get,
  HttpCode,
  Req,
  Res,
  UnauthorizedException,
  UseGuards,
} from '@nestjs/common';
import { Throttle, ThrottlerGuard } from '@nestjs/throttler';
import type { Request, Response } from 'express';
import { AuthService } from './auth.service';
import { GetUser } from './decorator/get-user.decorator';
import { Public } from './decorator/public.decorator';
import { LoginDto } from './dto/login.dto';
import { clearRefreshCookie, readRefreshCookie, setRefreshCookie } from './refresh-cookie';
import { clearMediaCookie, readMediaCookie, setMediaCookie } from './media-cookie';

@Controller('auth')
export class AuthController {
  constructor(private readonly authService: AuthService) {}

  @Public()
  @UseGuards(ThrottlerGuard)
  @Post('login')
  async login(@Body() loginDto: LoginDto, @Res({ passthrough: true }) res: Response) {
    const user = await this.authService.validateUser(
      loginDto.email,
      loginDto.password,
    );

    if (!user) {
      throw new UnauthorizedException('Invalid credentials');
    }

    const { refresh_token, media_token, ...body } = await this.authService.login(user);
    setRefreshCookie(res, refresh_token);
    setMediaCookie(res, media_token);
    return body;
  }

  @Public()
  @UseGuards(ThrottlerGuard)
  // Many users can share one public IP, and each refreshes every few minutes.
  @Throttle({ auth: { limit: 60, ttl: 60_000 } })
  @Post('refresh')
  async refreshTokens(@Req() req: Request, @Res({ passthrough: true }) res: Response) {
    try {
      const { refresh_token, media_token, ...body } = await this.authService.refreshTokens(readRefreshCookie(req) ?? '');
      setRefreshCookie(res, refresh_token);
      setMediaCookie(res, media_token);
      return body;
    } catch (error) {
      clearRefreshCookie(res);
      clearMediaCookie(res);
      throw error;
    }
  }

  // Public so a user whose access token already expired can still end the session.
  @Public()
  @Post('logout')
  async logout(@Req() req: Request, @Res({ passthrough: true }) res: Response) {
    const result = await this.authService.logout(readRefreshCookie(req));
    clearRefreshCookie(res);
    clearMediaCookie(res);
    return result;
  }

  // Called by nginx auth_request before serving /lscassets files.
  @Public()
  @Get('media')
  @HttpCode(204)
  async checkMediaAccess(@Req() req: Request) {
    if (!(await this.authService.isValidMediaToken(readMediaCookie(req)))) {
      throw new UnauthorizedException('Login required');
    }
  }

  @Get('profile')
  getProfile(@GetUser('id') userId: string) {
    return this.authService.getProfile(userId);
  }

  @Get('verify')
  async verifyToken(@GetUser() user: any) {
    return { valid: true, user: { id: user.id, email: user.email, role: user.role } };
  }
}
