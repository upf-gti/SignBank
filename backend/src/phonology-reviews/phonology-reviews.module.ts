import { Module } from '@nestjs/common';
import { EventEmitterModule } from '@nestjs/event-emitter';
import { PhonologyReviewsController } from './phonology-reviews.controller';
import { PhonologyReviewsService } from './phonology-reviews.service';

@Module({
  imports: [EventEmitterModule],
  controllers: [PhonologyReviewsController],
  providers: [PhonologyReviewsService],
  exports: [PhonologyReviewsService],
})
export class PhonologyReviewsModule {}
