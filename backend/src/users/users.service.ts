import { Injectable, NotFoundException, ForbiddenException, ConflictException, Logger } from '@nestjs/common';
import { UserRepository } from '../repositories/user.repository';
import { Prisma, Role } from '@prisma/client';
import * as argon2 from 'argon2';
import { CreateUserDto } from './dto/create-user.dto';
import { SessionsService } from '../auth/sessions.service';

@Injectable()
export class UsersService {
  private readonly logger = new Logger(UsersService.name);

  constructor(
    private readonly userRepository: UserRepository,
    private readonly sessions: SessionsService,
  ) {}

  async createUser(dto: CreateUserDto, createdById: string) {
    if (await this.userRepository.findByUsername(dto.username)) {
      throw new ConflictException('Username already exists');
    }
    if (await this.userRepository.findByEmail(dto.email)) {
      throw new ConflictException('Email already exists');
    }

    try {
      const user = await this.userRepository.create({
        username: dto.username,
        email: dto.email,
        name: dto.name,
        lastName: dto.lastName,
        password: await argon2.hash(dto.password),
        role: dto.role ?? Role.USER,
      });
      this.logger.log(`user created user_id=${user.id} role=${user.role} created_by=${createdById}`);
      const { password, accessToken, refreshToken, ...userWithoutSensitiveData } = user;
      return userWithoutSensitiveData;
    } catch (error) {
      if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2002') {
        throw new ConflictException('Username or email already exists');
      }
      throw error;
    }
  }

  async getAllUsers(includeInactive = false) {
    const users = await this.userRepository.findAll();
    return users
      .filter((user) => includeInactive || user.active)
      .map(user => {
        const { password, accessToken, refreshToken, tokenVersion, ...userWithoutSensitiveData } = user;
        return userWithoutSensitiveData;
      });
  }

  async updateUserRole(userId: string, newRole: Role) {
    const user = await this.userRepository.findById(userId);
    if (!user) {
      throw new NotFoundException('User not found');
    }

    // If trying to demote an admin to user, check if they're the last admin
    if (user.role === Role.ADMIN && user.active && newRole === Role.USER) {
      await this.assertAnotherActiveAdmin('Cannot demote the last admin user');
    }

    const updatedUser = await this.userRepository.update(userId, { role: newRole });
    await this.sessions.revokeAll(userId);
    const { password, accessToken, refreshToken, ...userWithoutSensitiveData } = updatedUser;
    return userWithoutSensitiveData;
  }

  /**
   * Users who created or reviewed requests are deactivated instead of deleted, so
   * their authorship stays on those requests; everyone else is removed.
   */
  async deleteUser(userId: string, actingAdminId: string) {
    const user = await this.findUserToRemove(userId, actingAdminId);

    if (await this.userRepository.hasGlossRequestHistory(userId)) {
      const deactivated = await this.deactivate(userId);
      return { ...deactivated, deactivated: true };
    }

    const deletedUser = await this.userRepository.delete(user.id);
    this.logger.log(`user deleted user_id=${userId} deleted_by=${actingAdminId}`);
    const { password, accessToken, refreshToken, tokenVersion, ...userWithoutSensitiveData } = deletedUser;
    return { ...userWithoutSensitiveData, deactivated: false };
  }

  async setActive(userId: string, active: boolean, actingAdminId: string) {
    if (!active) {
      await this.findUserToRemove(userId, actingAdminId);
      return this.deactivate(userId);
    }

    const user = await this.userRepository.findById(userId);
    if (!user) {
      throw new NotFoundException('User not found');
    }
    const updated = await this.userRepository.update(userId, { active: true });
    this.logger.log(`user reactivated user_id=${userId} reactivated_by=${actingAdminId}`);
    const { password, accessToken, refreshToken, tokenVersion, ...userWithoutSensitiveData } = updated;
    return userWithoutSensitiveData;
  }

  private async findUserToRemove(userId: string, actingAdminId: string) {
    if (userId === actingAdminId) {
      throw new ForbiddenException('You cannot remove your own account');
    }
    const user = await this.userRepository.findById(userId);
    if (!user) {
      throw new NotFoundException('User not found');
    }
    if (user.role === Role.ADMIN && user.active) {
      await this.assertAnotherActiveAdmin('Cannot remove the last admin user');
    }
    return user;
  }

  private async deactivate(userId: string) {
    const updated = await this.userRepository.update(userId, { active: false });
    await this.sessions.revokeAll(userId);
    this.logger.log(`user deactivated user_id=${userId}`);
    const { password, accessToken, refreshToken, tokenVersion, ...userWithoutSensitiveData } = updated;
    return userWithoutSensitiveData;
  }

  private async assertAnotherActiveAdmin(message: string) {
    if ((await this.userRepository.countActiveAdmins()) <= 1) {
      throw new ForbiddenException(message);
    }
  }

  async changePassword(userId: string, newPassword: string) {
    const user = await this.userRepository.findById(userId);
    if (!user) {
      throw new NotFoundException('User not found');
    }

    const hashedPassword = await argon2.hash(newPassword);
    const updatedUser = await this.userRepository.update(userId, { password: hashedPassword });
    await this.sessions.revokeAll(userId);
    const { password, accessToken, refreshToken, ...userWithoutSensitiveData } = updatedUser;
    return userWithoutSensitiveData;
  }
} 