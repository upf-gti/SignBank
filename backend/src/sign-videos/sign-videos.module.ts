import { Module } from '@nestjs/common';
import { SignVideosController } from './sign-videos.controller';
import { SignVideosService } from './sign-videos.service';
import { GlossDataModule } from '../gloss-data/gloss-data.module';
import { GlossAccessModule } from '../gloss-access/gloss-access.module';
import { PrismaModule } from '../prisma/prisma.module';
import { PhonologyValuesModule } from '../phonology-values/phonology-values.module';

@Module({
  imports: [PrismaModule, GlossDataModule, GlossAccessModule, PhonologyValuesModule],
  controllers: [SignVideosController],
  providers: [SignVideosService],
  exports: [SignVideosService],
})
export class SignVideosModule {} 