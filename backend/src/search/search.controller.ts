import { Controller, Get, Query } from '@nestjs/common';
import { Role } from '@prisma/client';
import { SearchService } from './search.service';
import { SearchQueryDto } from './dto/search.dto';
import { GetUser } from '../auth/decorator/get-user.decorator';

@Controller('search')
export class SearchController {
  constructor(private readonly searchService: SearchService) {}

  @Get()
  async search(@Query() searchQuery: SearchQueryDto, @GetUser('role') role: Role) {
    return this.searchService.search(searchQuery, role);
  }
}
