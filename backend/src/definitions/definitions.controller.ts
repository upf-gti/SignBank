import { Controller, Post, Put, Delete, Body, Param, UseGuards } from '@nestjs/common';
import { DefinitionsService } from './definitions.service';
import { CreateDefinitionDto, UpdateDefinitionDto, UpdateDefinitionTranslationDto, CreateDefinitionTranslationDto } from './dto/definition.dto';
import { JwtGuard } from '../auth/guard/jwt.guard';
import { RolesGuard } from '../auth/guard/roles.guard';
import { GetUser } from '../auth/decorator/get-user.decorator';
import { GlossAccessService, GlossEditor } from '../gloss-access/gloss-access.service';

@Controller('definitions')
@UseGuards(JwtGuard, RolesGuard)
export class DefinitionsController {
  constructor(
    private readonly definitionsService: DefinitionsService,
    private readonly glossAccess: GlossAccessService,
  ) {}

  @Post('gloss/:glossDataId')
  async createDefinition(
    @GetUser() user: GlossEditor,
    @Param('glossDataId') glossDataId: string,
    @Body() data: CreateDefinitionDto,
  ) {
    await this.glossAccess.assertCanEditGlossData(user, glossDataId);
    return this.definitionsService.createDefinition(glossDataId, data);
  }

  @Put('gloss/:glossDataId/:definitionId')
  async updateDefinition(
    @GetUser() user: GlossEditor,
    @Param('glossDataId') glossDataId: string,
    @Param('definitionId') definitionId: string,
    @Body() data: UpdateDefinitionDto,
  ) {
    await this.glossAccess.assertCanEditDefinition(user, definitionId);
    return this.definitionsService.updateDefinition(glossDataId, definitionId, data);
  }

  @Delete('gloss/:glossDataId/:definitionId')
  async deleteDefinition(
    @GetUser() user: GlossEditor,
    @Param('glossDataId') glossDataId: string,
    @Param('definitionId') definitionId: string,
  ) {
    await this.glossAccess.assertCanEditDefinition(user, definitionId);
    return this.definitionsService.deleteDefinition(glossDataId, definitionId);
  }

  @Delete('gloss/:glossDataId/:definitionId/video')
  async deleteDefinitionVideo(
    @GetUser() user: GlossEditor,
    @Param('glossDataId') glossDataId: string,
    @Param('definitionId') definitionId: string,
  ) {
    await this.glossAccess.assertCanEditDefinition(user, definitionId);
    return this.definitionsService.deleteDefinitionVideo(glossDataId, definitionId);
  }

  @Post(':definitionId/translations')
  async createDefinitionTranslation(
    @GetUser() user: GlossEditor,
    @Param('definitionId') definitionId: string,
    @Body() data: CreateDefinitionTranslationDto,
  ) {
    await this.glossAccess.assertCanEditDefinition(user, definitionId);
    return this.definitionsService.createDefinitionTranslation(definitionId, data);
  }

  @Put(':definitionId/translations/:translationId')
  async updateDefinitionTranslation(
    @GetUser() user: GlossEditor,
    @Param('definitionId') definitionId: string,
    @Param('translationId') translationId: string,
    @Body() data: UpdateDefinitionTranslationDto,
  ) {
    await this.glossAccess.assertCanEditDefinitionTranslation(user, translationId);
    return this.definitionsService.updateDefinitionTranslation(definitionId, translationId, data);
  }

  @Delete(':definitionId/translations/:translationId')
  async deleteDefinitionTranslation(
    @GetUser() user: GlossEditor,
    @Param('definitionId') definitionId: string,
    @Param('translationId') translationId: string,
  ) {
    await this.glossAccess.assertCanEditDefinitionTranslation(user, translationId);
    return this.definitionsService.deleteDefinitionTranslation(definitionId, translationId);
  }
}
