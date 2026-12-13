import { BadRequestException, Injectable, Logger, ServiceUnavailableException } from '@nestjs/common';
import { TypesenseService } from '../typesense/typesense.service';
import { SearchQueryDto } from './dto/search.dto';

@Injectable()
export class SearchService {
  private readonly logger = new Logger(SearchService.name);

  constructor(private readonly typesenseService: TypesenseService) {}

  async search(searchQuery: SearchQueryDto) {
    const searchParameters = {
      q: searchQuery.query,
      query_by: 'gloss,signVideoTitle,dominantConfiguration,nonDominantConfiguration,configurationChanges,description,dominantRelationBetweenArticulators,nonDominantRelationBetweenArticulators,location,movementRelatedOrientation,orientationRelatedToLocation,orientationChange,contactType,movementType,handedness',
      filter_by: searchQuery.filter_by,
      facet_by: searchQuery.facet_by,
      page: searchQuery.page,
      per_page: searchQuery.limit,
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
