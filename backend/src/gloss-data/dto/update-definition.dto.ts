import { IsString, IsNotEmpty, IsOptional, IsEnum, IsNumber, MaxLength } from 'class-validator';
import { TEXT_LIMITS } from '../../config/text-limits';
import { Language, LexicalCategory } from '@prisma/client';

export class UpdateDefinitionDto {
  @IsString()
  @IsOptional()
  @MaxLength(TEXT_LIMITS.title)
  title?: string;

  @IsString()
  @IsNotEmpty()
  @MaxLength(TEXT_LIMITS.longText)
  definition: string;

  @IsString()
  @IsOptional()
  videoDefinitionId?: string;

  @IsEnum(LexicalCategory)
  @IsOptional()
  lexicalCategory?: LexicalCategory;

  @IsNumber()
  @IsOptional()
  priority?: number;
}

export class UpdateDefinitionTranslationDto {
  @IsString()
  @IsNotEmpty()
  @MaxLength(TEXT_LIMITS.translation)
  translation: string;

  @IsEnum(Language)
  language: Language;
} 