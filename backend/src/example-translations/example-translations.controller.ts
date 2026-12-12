import { Controller, Post, Put, Delete, Body, Param, UseGuards } from '@nestjs/common';
import { ExampleTranslationsService } from './example-translations.service';
import { CreateExampleTranslationDto, UpdateExampleTranslationDto } from './dto/example-translation.dto';
import { JwtGuard } from '../auth/guard/jwt.guard';
import { RolesGuard } from '../auth/guard/roles.guard';
import { GetUser } from '../auth/decorator/get-user.decorator';
import { GlossAccessService, GlossEditor } from '../gloss-access/gloss-access.service';

@Controller('example-translations')
@UseGuards(JwtGuard, RolesGuard)
export class ExampleTranslationsController {
  constructor(
    private readonly exampleTranslationsService: ExampleTranslationsService,
    private readonly glossAccess: GlossAccessService,
  ) {}

  @Post(':exampleId')
  async createExampleTranslation(
    @GetUser() user: GlossEditor,
    @Param('exampleId') exampleId: string,
    @Body() data: CreateExampleTranslationDto
  ) {
    await this.glossAccess.assertCanEditExample(user, exampleId);
    return this.exampleTranslationsService.createExampleTranslation(exampleId, data);
  }

  @Put(':id')
  async updateExampleTranslation(
    @GetUser() user: GlossEditor,
    @Param('id') id: string,
    @Body() data: UpdateExampleTranslationDto
  ) {
    await this.glossAccess.assertCanEditExampleTranslation(user, id);
    return this.exampleTranslationsService.updateExampleTranslation(id, data);
  }

  @Delete(':id')
  async deleteExampleTranslation(@GetUser() user: GlossEditor, @Param('id') id: string) {
    await this.glossAccess.assertCanEditExampleTranslation(user, id);
    return this.exampleTranslationsService.deleteExampleTranslation(id);
  }
}
