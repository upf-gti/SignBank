import { IsString, IsOptional, MaxLength } from 'class-validator';
import { TEXT_LIMITS } from '../../config/text-limits';

export class CreateExampleDto {
  @IsString()
  @MaxLength(TEXT_LIMITS.longText)
  example: string;

  @IsString()
  @IsOptional()
  @MaxLength(TEXT_LIMITS.url)
  exampleVideoURL?: string;
}

export class UpdateExampleDto {
  @IsString()
  @IsOptional()
  @MaxLength(TEXT_LIMITS.longText)
  example?: string;

  @IsString()
  @IsOptional()
  @MaxLength(TEXT_LIMITS.url)
  exampleVideoURL?: string;
} 