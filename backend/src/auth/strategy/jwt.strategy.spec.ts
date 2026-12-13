import { UnauthorizedException } from '@nestjs/common';
import { JwtStrategy } from './jwt.strategy';

describe('JwtStrategy', () => {
  const prisma = { user: { findUnique: jest.fn() } };
  let strategy: JwtStrategy;

  beforeAll(() => {
    process.env.JWT_SECRET = process.env.JWT_SECRET || 'test-secret-0123456789abcdef0123456789';
  });

  beforeEach(() => {
    strategy = new JwtStrategy(prisma as any);
  });

  it('accepts a token signed for the current token version', async () => {
    prisma.user.findUnique.mockResolvedValue({ id: 'u1', role: 'USER', tokenVersion: 2, active: true, password: 'hash' });
    const user = await strategy.validate({ sub: 'u1', email: 'e', role: 'USER', ver: 2 });
    expect(user).toMatchObject({ id: 'u1' });
    expect(user).not.toHaveProperty('password');
  });

  it('rejects tokens issued before a revocation', async () => {
    prisma.user.findUnique.mockResolvedValue({ id: 'u1', role: 'USER', tokenVersion: 3 });
    await expect(strategy.validate({ sub: 'u1', email: 'e', role: 'USER', ver: 2 })).rejects.toBeInstanceOf(UnauthorizedException);
  });

  it('rejects media cookies used as API tokens', async () => {
    prisma.user.findUnique.mockResolvedValue({ id: 'u1', role: 'USER', tokenVersion: 2 });
    await expect(strategy.validate({ sub: 'u1', ver: 2, typ: 'media' } as any)).rejects.toBeInstanceOf(UnauthorizedException);
  });

  it('rejects tokens of deactivated users', async () => {
    prisma.user.findUnique.mockResolvedValue({ id: 'u1', role: 'USER', tokenVersion: 2, active: false });
    await expect(strategy.validate({ sub: 'u1', email: 'e', role: 'USER', ver: 2 })).rejects.toBeInstanceOf(UnauthorizedException);
  });

  it('rejects tokens of deleted users', async () => {
    prisma.user.findUnique.mockResolvedValue(null);
    await expect(strategy.validate({ sub: 'u1', email: 'e', role: 'USER', ver: 0 })).rejects.toBeInstanceOf(UnauthorizedException);
  });
});
