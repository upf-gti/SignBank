import { Module } from '@nestjs/common';
import { PrismaModule } from '../prisma/prisma.module';
import { GlossAccessService } from './gloss-access.service';

@Module({
  imports: [PrismaModule],
  providers: [GlossAccessService],
  exports: [GlossAccessService],
})
export class GlossAccessModule {}
