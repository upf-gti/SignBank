import { Injectable, UnauthorizedException } from '@nestjs/common';
import { createHash, randomBytes } from 'crypto';
import { PrismaService } from '../prisma/prisma.service';
import { refreshTokenTtlMs } from './auth.config';

const hashToken = (token: string) => createHash('sha256').update(token).digest('hex');

// Refresh tokens are stored only as hashes, one row per logged-in device.
@Injectable()
export class SessionsService {
  constructor(private readonly prisma: PrismaService) {}

  async create(userId: string): Promise<string> {
    const token = randomBytes(40).toString('hex');
    await this.prisma.session.create({
      data: {
        userId,
        tokenHash: hashToken(token),
        expiresAt: new Date(Date.now() + refreshTokenTtlMs()),
      },
    });
    return token;
  }

  /** Consumes a refresh token and issues a new one for the same user. */
  async rotate(token: string): Promise<{ userId: string; token: string }> {
    const session = await this.prisma.session.findUnique({ where: { tokenHash: hashToken(token) } });
    if (!session) throw new UnauthorizedException('Invalid refresh token');

    await this.prisma.session.delete({ where: { id: session.id } });
    if (session.expiresAt.getTime() <= Date.now()) {
      throw new UnauthorizedException('Refresh token expired');
    }

    return { userId: session.userId, token: await this.create(session.userId) };
  }

  async revoke(token: string): Promise<void> {
    await this.prisma.session.deleteMany({ where: { tokenHash: hashToken(token) } });
  }

  /** Ends every session of the user, including access tokens already issued. */
  async revokeAll(userId: string): Promise<void> {
    await this.prisma.$transaction([
      this.prisma.session.deleteMany({ where: { userId } }),
      this.prisma.user.update({ where: { id: userId }, data: { tokenVersion: { increment: 1 } } }),
    ]);
  }
}
