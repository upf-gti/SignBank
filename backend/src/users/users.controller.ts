import { Controller, Get, Post, Put, Patch, Delete, Param, Body, Query } from '@nestjs/common';
import { GetUser } from '../auth/decorator/get-user.decorator';
import { CreateUserDto } from './dto/create-user.dto';
import { ListUsersQueryDto, SetUserActiveDto } from './dto/user-activity.dto';
import { UsersService } from './users.service';
import { Roles } from '../auth/decorator/roles.decorator';
import { Role } from '@prisma/client';
import { UpdateUserRoleDto } from './dto/update-user-role.dto';
import { ChangePasswordDto } from './dto/change-password.dto';

@Controller('users')
@Roles(Role.ADMIN)
export class UsersController {
  constructor(private readonly usersService: UsersService) {}

  @Get()
  async getAllUsers(@Query() query: ListUsersQueryDto) {
    return this.usersService.getAllUsers(query.includeInactive ?? false);
  }

  @Post()
  async createUser(@GetUser('id') adminId: string, @Body() createUserDto: CreateUserDto) {
    return this.usersService.createUser(createUserDto, adminId);
  }

  @Put(':id/role')
  async updateUserRole(
    @Param('id') id: string,
    @Body() updateUserRoleDto: UpdateUserRoleDto
  ) {
    return this.usersService.updateUserRole(id, updateUserRoleDto.role);
  }

  @Delete(':id')
  async deleteUser(@GetUser('id') adminId: string, @Param('id') id: string) {
    return this.usersService.deleteUser(id, adminId);
  }

  @Patch(':id/active')
  async setActive(
    @GetUser('id') adminId: string,
    @Param('id') id: string,
    @Body() body: SetUserActiveDto,
  ) {
    return this.usersService.setActive(id, body.active, adminId);
  }

  @Put(':id/password')
  async changePassword(
    @Param('id') id: string,
    @Body() changePasswordDto: ChangePasswordDto
  ) {
    return this.usersService.changePassword(id, changePasswordDto.newPassword);
  }
} 