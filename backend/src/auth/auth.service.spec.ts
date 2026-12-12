import { Test, TestingModule } from '@nestjs/testing';
import { JwtService } from '@nestjs/jwt';
import { AuthService } from './auth.service';
import { UserRepository } from '../repositories/user.repository';

describe('AuthService', () => {
  let service: AuthService;
  let users: { findByEmail: jest.Mock; findById: jest.Mock };

  beforeEach(async () => {
    users = { findByEmail: jest.fn(), findById: jest.fn() };
    const module: TestingModule = await Test.createTestingModule({
      providers: [
        AuthService,
        { provide: UserRepository, useValue: users },
        { provide: JwtService, useValue: { sign: jest.fn(), signAsync: jest.fn() } },
      ],
    }).compile();

    service = module.get<AuthService>(AuthService);
  });

  it('should be defined', () => {
    expect(service).toBeDefined();
  });

  it('getProfile does not return the password or tokens', async () => {
    users.findById.mockResolvedValue({
      id: 'u1',
      email: 'u1@example.com',
      password: 'hash',
      accessToken: 'access',
      refreshToken: 'refresh',
    });

    const profile = await service.getProfile('u1');

    expect(profile).toEqual({ id: 'u1', email: 'u1@example.com' });
  });
});
