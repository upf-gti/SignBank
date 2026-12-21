import { Controller, Get, Param, Query } from '@nestjs/common';
import { Role } from '@prisma/client';
import { Roles } from '../auth/decorator/roles.decorator';
import { EbmlService } from './ebml.service';
import { EbmlQueryDto } from './dto/ebml-query.dto';

@Controller('glosses')
export class EbmlController {
  constructor(private readonly ebml: EbmlService) {}

  @Get(':id/ebml')
  @Roles(Role.EDITOR, Role.ADMIN)
  getGlossEbml(@Param('id') id: string, @Query() query: EbmlQueryDto) {
    return this.ebml.getGlossEbml(id, query.variant ?? 'original');
  }
}
