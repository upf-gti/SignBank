import { Module } from '@nestjs/common';
import { GlossDataController } from './gloss-data.controller';
import { GlossDataService } from './gloss-data.service';
import { PrismaModule } from '../prisma/prisma.module';
import { PhonologyValuesModule } from '../phonology-values/phonology-values.module';
import { GlossAccessModule } from '../gloss-access/gloss-access.module';

@Module({
  imports: [PrismaModule, GlossAccessModule, PhonologyValuesModule],
  controllers: [GlossDataController],
  providers: [GlossDataService],
  exports: [GlossDataService],
})
export class GlossDataModule {}
