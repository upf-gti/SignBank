import { IsNotEmpty, IsString, MaxLength } from 'class-validator';
import { TEXT_LIMITS } from '../../config/text-limits';

export class DeclineGlossRequestDto {
  @IsNotEmpty()
  @IsString()
  @MaxLength(TEXT_LIMITS.longText)
  denyReason: string;
} 