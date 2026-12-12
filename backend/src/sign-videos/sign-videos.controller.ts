import { Controller, Post, Body, Put, Param, Delete } from '@nestjs/common';
import { SignVideosService } from './sign-videos.service';
import { CreateSignVideoDto, UpdateSignVideoDto } from './dto';
import { GetUser } from '../auth/decorator/get-user.decorator';
import { GlossAccessService, GlossEditor } from '../gloss-access/gloss-access.service';

@Controller('sign-videos')
export class SignVideosController {
  constructor(
    private readonly signVideosService: SignVideosService,
    private readonly glossAccess: GlossAccessService,
  ) {}

  @Post()
  async create(@GetUser() user: GlossEditor, @Body() createSignVideoDto: CreateSignVideoDto) {
    await this.glossAccess.assertCanEditGlossData(user, createSignVideoDto.glossDataId);
    return this.signVideosService.create(createSignVideoDto);
  }

  @Put(':id')
  async update(
    @GetUser() user: GlossEditor,
    @Param('id') id: string,
    @Body() updateSignVideoDto: UpdateSignVideoDto,
  ) {
    await this.glossAccess.assertCanEditSignVideo(user, id);
    return this.signVideosService.update(id, updateSignVideoDto);
  }

  @Delete(':id')
  async remove(@GetUser() user: GlossEditor, @Param('id') id: string) {
    await this.glossAccess.assertCanEditSignVideo(user, id);
    return this.signVideosService.remove(id);
  }
}
