import { ArrayMaxSize, IsArray, IsEnum, IsInt, IsNotEmpty, IsString, IsUUID, MaxLength, Min } from 'class-validator';
import { RelationType } from '@prisma/client';
import { TEXT_LIMITS } from '../../config/text-limits';

export class UpdateGlossDto {
  @IsString()
  @IsNotEmpty()
  @MaxLength(TEXT_LIMITS.gloss)
  gloss: string;
}

export class CreateRelationDto {
  @IsUUID()
  targetGlossId: string;

  @IsEnum(RelationType)
  relationType: RelationType;
}

export class UpdateRelationDto {
  @IsEnum(RelationType)
  relationType: RelationType;
}

export class CreateMinimalPairDto {
  @IsUUID()
  targetGlossId: string;

  @IsString()
  @IsNotEmpty()
  @MaxLength(TEXT_LIMITS.shortText)
  distinction: string;
}

export class UpdateMinimalPairDto {
  @IsString()
  @IsNotEmpty()
  @MaxLength(TEXT_LIMITS.shortText)
  distinction: string;
}

export class PriorityDto {
  @IsInt()
  @Min(0)
  priority: number;
}

export class ReorderSignVideosDto {
  @IsArray()
  @ArrayMaxSize(200)
  @IsUUID('all', { each: true })
  signVideoIds: string[];
}

export class ReorderVideosDto {
  @IsArray()
  @ArrayMaxSize(200)
  @IsUUID('all', { each: true })
  videoIds: string[];
}
