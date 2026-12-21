import { Module } from '@nestjs/common';
import { GlossesController } from './glosses.controller';
import { GlossesService } from './glosses.service';
import { PrismaModule } from '../prisma/prisma.module';
import { GlossRequestsModule } from '../gloss-requests/gloss-requests.module';
import { GlossAccessModule } from '../gloss-access/gloss-access.module';
import { PhonologyReviewsModule } from '../phonology-reviews/phonology-reviews.module';

@Module({
  imports: [PrismaModule, GlossAccessModule, GlossRequestsModule, PhonologyReviewsModule],
  controllers: [GlossesController],
  providers: [GlossesService],
  exports: [GlossesService],
})
export class GlossesModule {} 