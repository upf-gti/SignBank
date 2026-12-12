import { Controller, Post, Put, Delete, Body, Param, UseGuards } from '@nestjs/common';
import { TranslationsService } from './translations.service';
import { CreateTranslationDto, UpdateTranslationDto } from './dto/translation.dto';
import { JwtGuard } from '../auth/guard/jwt.guard';
import { RolesGuard } from '../auth/guard/roles.guard';
import { GetUser } from '../auth/decorator/get-user.decorator';
import { GlossAccessService, GlossEditor } from '../gloss-access/gloss-access.service';

@Controller('translations')
@UseGuards(JwtGuard, RolesGuard)
export class TranslationsController {
  constructor(
    private readonly translationsService: TranslationsService,
    private readonly glossAccess: GlossAccessService,
  ) {}

  @Post('gloss/:glossDataId')
  async createGlossTranslation(
    @GetUser() user: GlossEditor,
    @Param('glossDataId') glossDataId: string,
    @Body() data: CreateTranslationDto,
  ) {
    await this.glossAccess.assertCanEditGlossData(user, glossDataId);
    return this.translationsService.createGlossTranslation(glossDataId, data);
  }

  @Put(':id')
  async updateGlossTranslation(
    @GetUser() user: GlossEditor,
    @Param('id') id: string,
    @Body() data: UpdateTranslationDto,
  ) {
    await this.glossAccess.assertCanEditGlossTranslation(user, id);
    return this.translationsService.updateGlossTranslation(id, data);
  }

  @Delete(':id')
  async deleteGlossTranslation(@GetUser() user: GlossEditor, @Param('id') id: string) {
    await this.glossAccess.assertCanEditGlossTranslation(user, id);
    return this.translationsService.deleteGlossTranslation(id);
  }
}
