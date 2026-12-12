import { Controller, Post, Put, Delete, Body, Param } from '@nestjs/common';
import { ExamplesService } from './examples.service';
import { CreateExampleDto, UpdateExampleDto } from './dto/example.dto';
import { GetUser } from '../auth/decorator/get-user.decorator';
import { GlossAccessService, GlossEditor } from '../gloss-access/gloss-access.service';

@Controller('examples')
export class ExamplesController {
  constructor(
    private readonly examplesService: ExamplesService,
    private readonly glossAccess: GlossAccessService,
  ) {}

  @Post('gloss/:glossDataId')
  async createExample(
    @GetUser() user: GlossEditor,
    @Param('glossDataId') glossDataId: string,
    @Body() data: CreateExampleDto
  ) {
    await this.glossAccess.assertCanEditGlossData(user, glossDataId);
    return this.examplesService.createExample(glossDataId, data);
  }

  @Put(':id')
  async updateExample(
    @GetUser() user: GlossEditor,
    @Param('id') id: string,
    @Body() data: UpdateExampleDto
  ) {
    await this.glossAccess.assertCanEditExample(user, id);
    return this.examplesService.updateExample(id, data);
  }

  @Delete(':id')
  async deleteExample(@GetUser() user: GlossEditor, @Param('id') id: string) {
    await this.glossAccess.assertCanEditExample(user, id);
    return this.examplesService.deleteExample(id);
  }

  @Delete(':id/video')
  async deleteExampleVideo(@GetUser() user: GlossEditor, @Param('id') id: string) {
    await this.glossAccess.assertCanEditExample(user, id);
    return this.examplesService.deleteExampleVideo(id);
  }
}
