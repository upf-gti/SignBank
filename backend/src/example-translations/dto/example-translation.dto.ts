import { IsString, IsEnum, MaxLength } from 'class-validator';
import { TEXT_LIMITS } from '../../config/text-limits';
import { Language } from '@prisma/client';

export class CreateExampleTranslationDto {
  @IsString()
  @MaxLength(TEXT_LIMITS.translation)
  translation: string;

  @IsEnum(Language)
  language: Language;
}

export class UpdateExampleTranslationDto {
  @IsString()
  @MaxLength(TEXT_LIMITS.translation)
  translation: string;

  @IsEnum(Language)
  language: Language;
} 