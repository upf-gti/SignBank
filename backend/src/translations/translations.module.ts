import { Module } from '@nestjs/common';
import { TranslationsController } from './translations.controller';
import { TranslationsService } from './translations.service';
import { PrismaModule } from '../prisma/prisma.module';
import { GlossDataModule } from '../gloss-data/gloss-data.module';
import { GlossAccessModule } from '../gloss-access/gloss-access.module';

@Module({
  imports: [PrismaModule, GlossDataModule, GlossAccessModule],
  controllers: [TranslationsController],
  providers: [TranslationsService],
  exports: [TranslationsService]
})
export class TranslationsModule {} 