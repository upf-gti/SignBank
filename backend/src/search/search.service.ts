import { BadRequestException, ForbiddenException, Injectable, Logger, ServiceUnavailableException } from '@nestjs/common';
import { Role } from '@prisma/client';
import { TypesenseService } from '../typesense/typesense.service';
import { SearchQueryDto, referencedFields } from './dto/search.dto';
import { REVIEW_INDEX_FIELDS } from '../typesense/types/gloss-index.type';

// Field and weight: the gloss itself first, then its translations, then the rest.
const SEARCH_FIELDS: [string, number][] = [
  ['gloss', 10],
  ['translations_ca', 8],
  ['translations_es', 8],
  ['translations_en', 8],
  ['signVideoTitle', 5],
  ['description', 3],
  ['dominantConfiguration', 1],
  ['nonDominantConfiguration', 1],
  ['configurationChanges', 1],
  ['dominantRelationBetweenArticulators', 1],
  ['nonDominantRelationBetweenArticulators', 1],
  ['location', 1],
  ['movementRelatedOrientation', 1],
  ['orientationRelatedToLocation', 1],
  ['orientationChange', 1],
  ['contactType', 1],
  ['movementType', 1],
  ['handedness', 1],
];

@Injectable()
export class SearchService {
  private readonly logger = new Logger(SearchService.name);

  constructor(private readonly typesenseService: TypesenseService) {}

  async search(searchQuery: SearchQueryDto, role: Role) {
    const seesReviews = role === Role.EDITOR || role === Role.ADMIN;
    if (!seesReviews) {
      const reviewFields: readonly string[] = REVIEW_INDEX_FIELDS;
      const used = referencedFields(searchQuery).filter((field) => reviewFields.includes(field));
      if (used.length) {
        throw new ForbiddenException(`Only editors can filter or facet on ${used.join(', ')}`);
      }
    }

    const searchParameters = {
      q: searchQuery.query,
      query_by: SEARCH_FIELDS.map(([field]) => field).join(','),
      query_by_weights: SEARCH_FIELDS.map(([, weight]) => weight).join(','),
      filter_by: searchQuery.filter_by,
      facet_by: searchQuery.facet_by,
      page: searchQuery.page,
      per_page: searchQuery.limit,
      exclude_fields: seesReviews ? undefined : REVIEW_INDEX_FIELDS.join(','),
    };

    try {
      const searchResults = await this.typesenseService.search(searchParameters);
      return {
        hits: searchResults.hits,
        page: searchResults.page,
        found: searchResults.found,
        facet_counts: searchResults.facet_counts,
      };
    } catch (error) {
      if ((error as { httpStatus?: number }).httpStatus === 400) {
        throw new BadRequestException('Invalid search parameters');
      }
      throw new ServiceUnavailableException('Search is unavailable');
    }
  }
}
