import { IsString, IsOptional, IsInt, Min, Max, MaxLength, Validate, ValidatorConstraint, ValidatorConstraintInterface } from 'class-validator';
import { Transform, Type } from 'class-transformer';

// Fields of the search index that clients may filter or facet on.
export const SEARCHABLE_FIELDS = new Set([
  'gloss',
  'glossId',
  'signVideoTitle',
  'description',
  'isCompound',
  'lexicalCategory',
  'lexicalCategories',
  'handedness',
  'dominantConfiguration',
  'nonDominantConfiguration',
  'dominantRelationBetweenArticulators',
  'nonDominantRelationBetweenArticulators',
  'configurationChanges',
  'location',
  'movementRelatedOrientation',
  'orientationRelatedToLocation',
  'orientationChange',
  'contactType',
  'movementType',
  'movementDirection',
  'repeatedMovement',
  'vocalization',
  'nonManualComponent',
  'inicialization',
  'reviewAccepted',
  'reviewedFields',
  'reviewState',
]);

// The frontend sends clauses like  field:='VALUE'  or  field:=true  joined by " && ".
const FILTER_CLAUSE = /^([A-Za-z]+):=(?:'[^']*'|true|false)$/;

/** Index fields a search filters or facets on. Only call it on a validated query. */
export function referencedFields(query: { filter_by?: string; facet_by?: string }): string[] {
  const filtered = (query.filter_by ?? '')
    .split(' && ')
    .map((clause) => FILTER_CLAUSE.exec(clause.trim())?.[1])
    .filter((field): field is string => Boolean(field));
  const faceted = (query.facet_by ?? '')
    .split(',')
    .map((field) => field.trim())
    .filter(Boolean);
  return [...new Set([...filtered, ...faceted])];
}

@ValidatorConstraint({ name: 'searchFilter' })
class SearchFilterConstraint implements ValidatorConstraintInterface {
  validate(value: unknown): boolean {
    if (typeof value !== 'string') return false;
    return value.split(' && ').every((clause) => {
      const match = FILTER_CLAUSE.exec(clause.trim());
      return !!match && SEARCHABLE_FIELDS.has(match[1]);
    });
  }

  defaultMessage(): string {
    return 'filter_by must be field:=\'value\' clauses on searchable fields joined by &&';
  }
}

@ValidatorConstraint({ name: 'searchFacets' })
class SearchFacetsConstraint implements ValidatorConstraintInterface {
  validate(value: unknown): boolean {
    return typeof value === 'string' && value.split(',').every((field) => SEARCHABLE_FIELDS.has(field.trim()));
  }

  defaultMessage(): string {
    return 'facet_by must be a comma-separated list of searchable fields';
  }
}

export class SearchQueryDto {
  @IsString()
  @MaxLength(200)
  query: string;

  @IsInt()
  @Min(1)
  @Max(1000)
  @IsOptional()
  @Type(() => Number)
  @Transform(({ value }) => parseInt(value))
  page?: number = 1;

  @IsInt()
  @Min(1)
  @Max(100)
  @IsOptional()
  @Type(() => Number)
  @Transform(({ value }) => parseInt(value))
  limit?: number = 10;

  @IsString()
  @IsOptional()
  @MaxLength(1000)
  @Validate(SearchFacetsConstraint)
  facet_by?: string;

  @IsString()
  @IsOptional()
  @MaxLength(2000)
  @Validate(SearchFilterConstraint)
  filter_by?: string;
}
