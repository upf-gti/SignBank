import { UnauthorizedException } from '@nestjs/common';
import { createHash } from 'crypto';
import { SessionsService } from './sessions.service';

const sha256 = (value: string) => createHash('sha256').update(value).digest('hex');

describe('SessionsService', () => {
  let prisma: any;
  let service: SessionsService;

  beforeEach(() => {
    prisma = {
      session: {
        create: jest.fn().mockResolvedValue({}),
        findUnique: jest.fn(),
        delete: jest.fn().mockResolvedValue({}),
        deleteMany: jest.fn().mockResolvedValue({}),
      },
      user: { update: jest.fn().mockReturnValue('update-op') },
      $transaction: jest.fn().mockResolvedValue([]),
    };
    service = new SessionsService(prisma);
  });

  it('stores only a hash of the refresh token, with an expiry', async () => {
    const token = await service.create('u1');

    const { data } = prisma.session.create.mock.calls[0][0];
    expect(token).toHaveLength(80);
    expect(data.tokenHash).toBe(sha256(token));
    expect(data.tokenHash).not.toContain(token);
    expect(data.expiresAt.getTime()).toBeGreaterThan(Date.now());
  });

  it('rotates a valid token into a new one and deletes the old session', async () => {
    prisma.session.findUnique.mockResolvedValue({ id: 's1', userId: 'u1', expiresAt: new Date(Date.now() + 60_000) });

    const result = await service.rotate('a'.repeat(80));

    expect(prisma.session.findUnique).toHaveBeenCalledWith({ where: { tokenHash: sha256('a'.repeat(80)) } });
    expect(prisma.session.delete).toHaveBeenCalledWith({ where: { id: 's1' } });
    expect(result.userId).toBe('u1');
    expect(result.token).not.toBe('a'.repeat(80));
  });

  it('rejects an unknown token', async () => {
    prisma.session.findUnique.mockResolvedValue(null);
    await expect(service.rotate('a'.repeat(80))).rejects.toBeInstanceOf(UnauthorizedException);
  });

  it('rejects and removes an expired session', async () => {
    prisma.session.findUnique.mockResolvedValue({ id: 's1', userId: 'u1', expiresAt: new Date(Date.now() - 1) });

    await expect(service.rotate('a'.repeat(80))).rejects.toBeInstanceOf(UnauthorizedException);
    expect(prisma.session.delete).toHaveBeenCalledWith({ where: { id: 's1' } });
    expect(prisma.session.create).not.toHaveBeenCalled();
  });

  it('revokeAll deletes the sessions and bumps the token version', async () => {
    await service.revokeAll('u1');

    expect(prisma.session.deleteMany).toHaveBeenCalledWith({ where: { userId: 'u1' } });
    expect(prisma.user.update).toHaveBeenCalledWith({ where: { id: 'u1' }, data: { tokenVersion: { increment: 1 } } });
  });
});
