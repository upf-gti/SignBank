import { Injectable } from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service';
import { User, Role } from '@prisma/client';
import { Prisma } from '@prisma/client';

@Injectable()
export class UserRepository {
  constructor(private prisma: PrismaService) {}

  async create(data: Prisma.UserCreateInput): Promise<User> {
    return this.prisma.user.create({
      data,
    });
  }

  async findById(id: string): Promise<User | null> {
    return this.prisma.user.findUnique({
      where: { id },
    });
  }

  async findByEmail(email: string): Promise<User | null> {
    return this.prisma.user.findUnique({
      where: { email },
    });
  }

  async findByUsername(username: string): Promise<User | null> {
    return this.prisma.user.findUnique({
      where: { username },
    });
  }

  async update(id: string, data: Prisma.UserUpdateInput): Promise<User> {
    return this.prisma.user.update({
      where: { id },
      data,
    });
  }

  async delete(id: string): Promise<User> {
    return this.prisma.user.delete({
      where: { id },
    });
  }

  async findAll(): Promise<User[]> {
    return this.prisma.user.findMany();
  }

  async findByRole(role: Role): Promise<User[]> {
    return this.prisma.user.findMany({
      where: { role },
    });
  }

  async countActiveAdmins(): Promise<number> {
    return this.prisma.user.count({
      where: { role: Role.ADMIN, active: true },
    });
  }

  async hasGlossRequestHistory(userId: string): Promise<boolean> {
    const count = await this.prisma.glossRequest.count({
      where: { OR: [{ creatorId: userId }, { acceptedById: userId }, { deniedById: userId }] },
    });
    return count > 0;
  }

  async countByRole(role: Role): Promise<number> {
    return this.prisma.user.count({
      where: { role },
    });
  }
} 