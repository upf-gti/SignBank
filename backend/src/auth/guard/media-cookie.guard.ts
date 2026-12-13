import { CanActivate, ExecutionContext, Injectable, UnauthorizedException } from '@nestjs/common';
import type { Request } from 'express';
import { AuthService } from '../auth.service';
import { readMediaCookie } from '../media-cookie';

@Injectable()
export class MediaCookieGuard implements CanActivate {
  constructor(private readonly authService: AuthService) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const request = context.switchToHttp().getRequest<Request>();
    if (!(await this.authService.isValidMediaToken(readMediaCookie(request)))) {
      throw new UnauthorizedException('Login required');
    }
    return true;
  }
}
