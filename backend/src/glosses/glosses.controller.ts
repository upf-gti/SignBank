import { Controller, Get, Param } from '@nestjs/common';
import { Role } from '@prisma/client';
import { GlossesService } from './glosses.service';
import { Roles } from '../auth/decorator/roles.decorator';
import { GetUser } from '../auth/decorator/get-user.decorator';
import { GlossAccessService, GlossEditor } from '../gloss-access/gloss-access.service';

@Controller('glosses')
export class GlossesController {
  constructor(
    private readonly glossesService: GlossesService,
    private readonly glossAccess: GlossAccessService,
  ) {}

  @Get(':id')
  async getGlossById(@GetUser() user: GlossEditor, @Param('id') id: string) {
    await this.glossAccess.assertCanViewGlossData(user, id);
    return this.glossesService.getGlossById(id, user);
  }

  @Get(':id/draft')
  @Roles(Role.EDITOR, Role.ADMIN)
  getGlossDraft(@GetUser() user: GlossEditor, @Param('id') id: string) {
    return this.glossesService.getGlossDraft(id, user);
  }
}
