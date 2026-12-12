// src/auth/auth.controller.ts
import {
  Body,
  Controller,
  Post,
  Get,
  UnauthorizedException,
  UseGuards,
} from '@nestjs/common';
import { Throttle, ThrottlerGuard } from '@nestjs/throttler';
import { AuthService } from './auth.service';
import { GetUser } from './decorator/get-user.decorator';
import { Public } from './decorator/public.decorator';
import { LoginDto } from './dto/login.dto';

@Controller('auth')
export class AuthController {
  constructor(private readonly authService: AuthService) {}

  @Public()
  @UseGuards(ThrottlerGuard)
  @Post('login')
  async login(@Body() loginDto: LoginDto) {
    const user = await this.authService.validateUser(
      loginDto.email,
      loginDto.password,
    );

    if (!user) {
      throw new UnauthorizedException('Invalid credentials');
    }

    return this.authService.login(user);
  }

  @Public()
  @UseGuards(ThrottlerGuard)
  // Many users can share one public IP, and each refreshes every few minutes.
  @Throttle({ auth: { limit: 60, ttl: 60_000 } })
  @Post('refresh')
  async refreshTokens(@Body() body: { refresh_token: string }) {
    return this.authService.refreshTokens(body.refresh_token);
  }

  @Post('logout')
  async logout(@GetUser('id') userId: string, @Body() body: { refresh_token?: string }) {
    return this.authService.logout(userId, body?.refresh_token);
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
