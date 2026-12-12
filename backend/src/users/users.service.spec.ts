import { ConflictException } from '@nestjs/common';
import { Role } from '@prisma/client';
import { plainToInstance } from 'class-transformer';
import { validate } from 'class-validator';
import { GUARDS_METADATA } from '@nestjs/common/constants';
import { UsersService } from './users.service';
import { UsersController } from './users.controller';
import { CreateUserDto } from './dto/create-user.dto';
import { ROLES_KEY } from '../auth/decorator/roles.decorator';
import { JwtGuard } from '../auth/guard/jwt.guard';
import { RolesGuard } from '../auth/guard/roles.guard';

const validInput = {
  username: 'ana',
  email: 'ana@example.com',
  name: 'Ana',
  lastName: 'Puig',
  password: 'secret123',
};

describe('UsersService.createUser', () => {
  let repo: any;
  let service: UsersService;

  beforeEach(() => {
    repo = {
      findByUsername: jest.fn().mockResolvedValue(null),
      findByEmail: jest.fn().mockResolvedValue(null),
      create: jest.fn().mockImplementation(async (data) => ({
        id: 'u1',
        accessToken: null,
        refreshToken: null,
        ...data,
      })),
    };
    service = new UsersService(repo);
  });

  it('creates a USER by default with a hashed password and no secrets in the response', async () => {
    const user = await service.createUser({ ...validInput }, 'admin-1');

    const created = repo.create.mock.calls[0][0];
    expect(created.role).toBe(Role.USER);
    expect(created.password).not.toBe(validInput.password);
    expect(user).not.toHaveProperty('password');
    expect(user).not.toHaveProperty('accessToken');
    expect(user).not.toHaveProperty('refreshToken');
  });

  it('creates an ADMIN when an admin asks for it', async () => {
    await service.createUser({ ...validInput, role: Role.ADMIN }, 'admin-1');
    expect(repo.create.mock.calls[0][0].role).toBe(Role.ADMIN);
  });

  it('rejects a duplicate username or email with 409', async () => {
    repo.findByEmail.mockResolvedValue({ id: 'existing' });
    await expect(service.createUser({ ...validInput }, 'admin-1')).rejects.toBeInstanceOf(ConflictException);
  });
});

describe('CreateUserDto', () => {
  const errorsFor = async (input: object) =>
    (await validate(plainToInstance(CreateUserDto, input))).map((e) => e.property);

  it('accepts a valid user', async () => {
    expect(await errorsFor(validInput)).toEqual([]);
  });

  it('rejects an invalid email, a short password and an unknown role', async () => {
    expect(
      await errorsFor({ ...validInput, email: 'not-an-email', password: '123', role: 'SUPERUSER' }),
    ).toEqual(expect.arrayContaining(['email', 'password', 'role']));
  });

  it('requires name and last name', async () => {
    expect(await errorsFor({ ...validInput, name: '  ', lastName: undefined })).toEqual(
      expect.arrayContaining(['name', 'lastName']),
    );
  });
});

describe('UsersController', () => {
  it('is restricted to logged-in admins', () => {
    expect(Reflect.getMetadata(GUARDS_METADATA, UsersController)).toEqual([JwtGuard, RolesGuard]);
    expect(Reflect.getMetadata(ROLES_KEY, UsersController)).toEqual([Role.ADMIN]);
  });
});
