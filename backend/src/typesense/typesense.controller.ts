import { Controller, Post, Get } from '@nestjs/common';
import { Role } from '@prisma/client';
import { TypesenseService } from './typesense.service';
import { Roles } from '../auth/decorator/roles.decorator';

@Controller('typesense')
@Roles(Role.ADMIN)
export class TypesenseController {
  constructor(private readonly typesenseService: TypesenseService) {}

  @Post('sync')
  async syncAllVideos() {
    return this.typesenseService.syncAllVideos();
  }

  @Post('sync/init')
  async ensureCollection() {
    return this.typesenseService.ensureCollectionExists();
  }

  @Post('sync/recreate')
  async recreateCollection() {
    await this.typesenseService.recreateCollection();
    return this.typesenseService.syncAllVideos();
  }

  @Get('status')
  async getStatus() {
    return this.typesenseService.getCollectionStatus();
  }
}
