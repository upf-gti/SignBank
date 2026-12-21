import { Module } from '@nestjs/common';
import { PhonologyReviewsService } from './phonology-reviews.service';

@Module({
  providers: [PhonologyReviewsService],
  exports: [PhonologyReviewsService],
})
export class PhonologyReviewsModule {}
