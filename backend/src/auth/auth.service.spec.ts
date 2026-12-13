import { HttpException, UnauthorizedException } from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import * as argon2 from 'argon2';
import { AuthService } from './auth.service';
import { LoginAttemptsService } from './login-attempts.service';

describe('AuthService', () => {
  let users: { findByEmail: jest.Mock; findById: jest.Mock };
  let sessions: { create: jest.Mock; rotate: jest.Mock; revoke: jest.Mock; revokeAll: jest.Mock };
  let jwt: { sign: jest.Mock; verify: jest.Mock };
  let service: AuthService;
  const user = { id: 'u1', email: 'u1@example.com', username: 'u1', role: 'USER', tokenVersion: 3, active: true } as any;

  beforeEach(() => {
    users = { findByEmail: jest.fn(), findById: jest.fn() };
    sessions = { create: jest.fn().mockResolvedValue('r'.repeat(80)), rotate: jest.fn(), revoke: jest.fn(), revokeAll: jest.fn() };
    jwt = { sign: jest.fn().mockReturnValue('access'), verify: jest.fn() } as any;
    service = new AuthService(users as any, jwt as unknown as JwtService, sessions as any, new LoginAttemptsService());
  });

  it('getProfile does not return the password or tokens', async () => {
    users.findById.mockResolvedValue({
      id: 'u1',
      email: 'u1@example.com',
      password: 'hash',
      accessToken: 'access',
      refreshToken: 'refresh',
      tokenVersion: 0,
    });

    expect(await service.getProfile('u1')).toEqual({ id: 'u1', email: 'u1@example.com' });
  });

  it('login signs the current token version and opens a session', async () => {
    const result = await service.login(user);

    expect(jwt.sign).toHaveBeenCalledWith(expect.objectContaining({ sub: 'u1', ver: 3 }));
    expect(sessions.create).toHaveBeenCalledWith('u1');
    expect(result.refresh_token).toHaveLength(80);
  });

  it('refresh rotates the session and signs a new access token', async () => {
    sessions.rotate.mockResolvedValue({ userId: 'u1', token: 'n'.repeat(80) });
    users.findById.mockResolvedValue(user);

    const result = await service.refreshTokens('o'.repeat(80));

    expect(sessions.rotate).toHaveBeenCalledWith('o'.repeat(80));
    expect(result).toEqual({
      access_token: 'access',
      media_token: 'access',
      refresh_token: 'n'.repeat(80),
      user: { id: 'u1', username: 'u1', email: 'u1@example.com', role: 'USER' },
    });
  });

  it('refresh rejects malformed tokens without touching sessions', async () => {
    await expect(service.refreshTokens('short')).rejects.toBeInstanceOf(UnauthorizedException);
    expect(sessions.rotate).not.toHaveBeenCalled();
  });

  it('logout ends only the session of the given refresh token', async () => {
    await service.logout('r'.repeat(80));
    expect(sessions.revoke).toHaveBeenCalledWith('r'.repeat(80));
    expect(sessions.revokeAll).not.toHaveBeenCalled();

    await service.logout(undefined);
    expect(sessions.revoke).toHaveBeenCalledTimes(1);
  });

  it('locks an account after repeated failed logins', async () => {
    users.findByEmail.mockResolvedValue({ ...user, password: await argon2.hash('right-password') });

    for (let i = 0; i < 10; i++) {
      expect(await service.validateUser('u1@example.com', 'wrong')).toBeNull();
    }

    await expect(service.validateUser('U1@example.com', 'right-password')).rejects.toBeInstanceOf(HttpException);
  });

  describe('isValidMediaToken', () => {
    it('accepts a media token of a user whose sessions were not revoked', async () => {
      jwt.verify.mockReturnValue({ sub: 'u1', ver: 3, typ: 'media' });
      users.findById.mockResolvedValue(user);
      expect(await service.isValidMediaToken('token')).toBe(true);
    });

    it('rejects a revoked, forged or non-media token', async () => {
      users.findById.mockResolvedValue(user);

      jwt.verify.mockReturnValue({ sub: 'u1', ver: 2, typ: 'media' });
      expect(await service.isValidMediaToken('token')).toBe(false);

      jwt.verify.mockReturnValue({ sub: 'u1', ver: 3, email: 'e', role: 'USER' });
      expect(await service.isValidMediaToken('access-token')).toBe(false);

      jwt.verify.mockImplementation(() => {
        throw new Error('invalid signature');
      });
      expect(await service.isValidMediaToken('forged')).toBe(false);
      expect(await service.isValidMediaToken(undefined)).toBe(false);
    });
  });

  it('rejects a deactivated account even with the right password', async () => {
    users.findByEmail.mockResolvedValue({ ...user, active: false, password: await argon2.hash('right-password') });
    expect(await service.validateUser('u1@example.com', 'right-password')).toBeNull();
  });

  it('refuses to refresh the session of a deactivated account', async () => {
    sessions.rotate.mockResolvedValue({ userId: 'u1', token: 'n'.repeat(80) });
    users.findById.mockResolvedValue({ ...user, active: false });
    await expect(service.refreshTokens('o'.repeat(80))).rejects.toBeInstanceOf(UnauthorizedException);
  });

  it('accepts the right password and clears earlier failures', async () => {
    users.findByEmail.mockResolvedValue({ ...user, password: await argon2.hash('right-password') });
    await service.validateUser('u1@example.com', 'wrong');

    expect(await service.validateUser('u1@example.com', 'right-password')).toMatchObject({ id: 'u1' });
  });
});
