import { IsIn, IsOptional } from 'class-validator';
import { EbmlVariant } from '../ebml.service';

export class EbmlQueryDto {
  /** original: the stored phonology. suggested: with each review's suggested value applied. */
  @IsOptional()
  @IsIn(['original', 'suggested'])
  variant?: EbmlVariant;
}
