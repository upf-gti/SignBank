import { ConflictException, ForbiddenException } from '@nestjs/common';
import { Role } from '@prisma/client';
import { plainToInstance } from 'class-transformer';
import { validate } from 'class-validator';
import { UsersService } from './users.service';
import { UsersController } from './users.controller';
import { CreateUserDto } from './dto/create-user.dto';
import { ROLES_KEY } from '../auth/decorator/roles.decorator';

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
    service = new UsersService(repo, { revokeAll: jest.fn() } as any);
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
  it('is restricted to admins', () => {
    expect(Reflect.getMetadata(ROLES_KEY, UsersController)).toEqual([Role.ADMIN]);
  });
});

describe('UsersService removal', () => {
  let repo: any;
  let sessions: { revokeAll: jest.Mock };
  let service: UsersService;
  const row = (overrides: object = {}) => ({
    id: 'u2', role: Role.USER, active: true, password: 'hash', accessToken: null, refreshToken: null, tokenVersion: 0,
    ...overrides,
  });

  beforeEach(() => {
    repo = {
      findById: jest.fn().mockResolvedValue(row()),
      hasGlossRequestHistory: jest.fn().mockResolvedValue(false),
      countActiveAdmins: jest.fn().mockResolvedValue(2),
      update: jest.fn().mockImplementation(async (id, data) => row({ id, ...data })),
      delete: jest.fn().mockImplementation(async (id) => row({ id })),
    };
    sessions = { revokeAll: jest.fn() };
    service = new UsersService(repo, sessions as any);
  });

  it('deletes a user with no request history', async () => {
    const result = await service.deleteUser('u2', 'admin-1');
    expect(repo.delete).toHaveBeenCalledWith('u2');
    expect(result).toMatchObject({ deactivated: false });
  });

  it('deactivates a user with request history, ends their sessions and keeps the row', async () => {
    repo.hasGlossRequestHistory.mockResolvedValue(true);

    const result = await service.deleteUser('u2', 'admin-1');

    expect(repo.delete).not.toHaveBeenCalled();
    expect(repo.update).toHaveBeenCalledWith('u2', { active: false });
    expect(sessions.revokeAll).toHaveBeenCalledWith('u2');
    expect(result).toMatchObject({ deactivated: true, active: false });
    expect(result).not.toHaveProperty('password');
  });

  it('never removes or demotes the last active admin', async () => {
    repo.findById.mockResolvedValue(row({ role: Role.ADMIN }));
    repo.countActiveAdmins.mockResolvedValue(1);

    await expect(service.deleteUser('u2', 'admin-1')).rejects.toBeInstanceOf(ForbiddenException);
    await expect(service.setActive('u2', false, 'admin-1')).rejects.toBeInstanceOf(ForbiddenException);
    await expect(service.updateUserRole('u2', Role.USER)).rejects.toBeInstanceOf(ForbiddenException);
    await expect(service.updateUserRole('u2', Role.EDITOR)).rejects.toBeInstanceOf(ForbiddenException);
  });

  it('can make a user an editor', async () => {
    const result = await service.updateUserRole('u2', Role.EDITOR);

    expect(repo.update).toHaveBeenCalledWith('u2', { role: Role.EDITOR });
    expect(sessions.revokeAll).toHaveBeenCalledWith('u2');
    expect(result.role).toBe(Role.EDITOR);
  });

  it('does not let admins remove their own account', async () => {
    await expect(service.deleteUser('admin-1', 'admin-1')).rejects.toBeInstanceOf(ForbiddenException);
  });

  it('reactivates a user', async () => {
    repo.findById.mockResolvedValue(row({ active: false }));
    await expect(service.setActive('u2', true, 'admin-1')).resolves.toMatchObject({ active: true });
  });
});
