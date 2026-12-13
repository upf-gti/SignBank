import { Module } from '@nestjs/common';
import { PrismaModule } from '../prisma/prisma.module';
import { TypesenseModule } from '../typesense/typesense.module';
import { HealthController } from './health.controller';

@Module({
  imports: [PrismaModule, TypesenseModule],
  controllers: [HealthController],
})
export class HealthModule {}
