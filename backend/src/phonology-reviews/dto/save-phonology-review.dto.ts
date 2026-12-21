import { IsOptional, IsString, MaxLength, ValidateIf } from 'class-validator';

export class SavePhonologyReviewDto {
  /** Catalog code of the suggested value; null flags the field without one. */
  @ValidateIf((dto) => dto.suggestion !== null)
  @IsString()
  @MaxLength(100)
  suggestion: string | null;

  @IsOptional()
  @IsString()
  @MaxLength(5000)
  notes?: string;
}
