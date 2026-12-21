import { IsBoolean } from 'class-validator';

export class SetReviewAcceptedDto {
  @IsBoolean()
  accepted: boolean;
}
