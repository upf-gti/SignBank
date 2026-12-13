import { Language, LexicalCategory } from '@prisma/client'
import { IsString, IsNotEmpty, IsOptional, IsEnum, IsNumber, MaxLength } from 'class-validator';
import { TEXT_LIMITS } from '../../config/text-limits';

export class CreateDefinitionDto {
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
  @MaxLength(TEXT_LIMITS.url)
  videoDefinitionUrl?: string;

  @IsEnum(LexicalCategory)
  @IsOptional()
  lexicalCategory?: LexicalCategory;

  @IsNumber()
  @IsOptional()
  priority?: number;
}

export class UpdateDefinitionDto {
  @IsString()
  @IsOptional()
  @MaxLength(TEXT_LIMITS.title)
  title?: string;

  @IsString()
  @IsOptional()
  @MaxLength(TEXT_LIMITS.longText)
  definition?: string;

  @IsString()
  @IsOptional()
  @MaxLength(TEXT_LIMITS.url)
  videoDefinitionUrl?: string;

  @IsEnum(LexicalCategory)
  @IsOptional()
  lexicalCategory?: LexicalCategory;

  @IsNumber()
  @IsOptional()
  priority?: number;
}

export class CreateDefinitionTranslationDto {
  @IsString()
  @IsNotEmpty()
  @MaxLength(TEXT_LIMITS.translation)
  translation: string;

  @IsEnum(Language)
  language: Language;
}

export class UpdateDefinitionTranslationDto {
  @IsString()
  @IsNotEmpty()
  @MaxLength(TEXT_LIMITS.translation)
  translation: string;

  @IsEnum(Language)
  language: Language;
} 