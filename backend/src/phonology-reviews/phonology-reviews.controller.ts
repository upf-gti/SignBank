import { Body, Controller, Delete, HttpCode, Param, ParseEnumPipe, Put } from '@nestjs/common';
import { PhonologyReviewField, Role } from '@prisma/client';
import { Roles } from '../auth/decorator/roles.decorator';
import { GetUser } from '../auth/decorator/get-user.decorator';
import { PhonologyReviewsService } from './phonology-reviews.service';
import { SavePhonologyReviewDto } from './dto/save-phonology-review.dto';
import { SetReviewAcceptedDto } from './dto/set-review-accepted.dto';

const fieldPipe = new ParseEnumPipe(PhonologyReviewField);

@Controller()
@Roles(Role.EDITOR, Role.ADMIN)
export class PhonologyReviewsController {
  constructor(private readonly reviews: PhonologyReviewsService) {}

  @Put('video-data/:videoDataId/reviews/:field')
  flagField(
    @Param('videoDataId') videoDataId: string,
    @Param('field', fieldPipe) field: PhonologyReviewField,
    @Body() dto: SavePhonologyReviewDto,
    @GetUser('id') userId: string,
  ) {
    return this.reviews.flagField(videoDataId, field, { suggestion: dto.suggestion, notes: dto.notes ?? '' }, userId);
  }

  @Delete('video-data/:videoDataId/reviews/:field')
  @HttpCode(204)
  async clearField(
    @Param('videoDataId') videoDataId: string,
    @Param('field', fieldPipe) field: PhonologyReviewField,
    @GetUser('id') userId: string,
  ) {
    await this.reviews.clearField(videoDataId, field, userId);
  }

  @Put('glosses/:id/review-accepted')
  setGlossAccepted(@Param('id') glossId: string, @Body() dto: SetReviewAcceptedDto, @GetUser('id') userId: string) {
    return this.reviews.setGlossAccepted(glossId, dto.accepted, userId);
  }
}
