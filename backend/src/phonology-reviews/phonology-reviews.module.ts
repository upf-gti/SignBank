import { Module } from '@nestjs/common';
import { PhonologyReviewsController } from './phonology-reviews.controller';
import { PhonologyReviewsService } from './phonology-reviews.service';

@Module({
  controllers: [PhonologyReviewsController],
  providers: [PhonologyReviewsService],
  exports: [PhonologyReviewsService],
})
export class PhonologyReviewsModule {}
