import { Controller, Get, Post, Put, Body, Patch, Param, Delete } from '@nestjs/common';
import { GlossDataService } from './gloss-data.service';
import { GetUser } from '../auth/decorator/get-user.decorator';
import { GlossAccessService, GlossEditor } from '../gloss-access/gloss-access.service';
import { Roles } from '../auth/decorator/roles.decorator';
import { Role } from '@prisma/client';
import { UpdateCompoundDto } from './dto/update-compound.dto';
import {
  CreateMinimalPairDto,
  CreateRelationDto,
  PriorityDto,
  ReorderSignVideosDto,
  ReorderVideosDto,
  UpdateGlossDto,
  UpdateMinimalPairDto,
  UpdateRelationDto,
} from './dto/gloss-data-requests.dto';

@Controller('gloss-data')
export class GlossDataController {
  constructor(
    private readonly glossDataService: GlossDataService,
    private readonly glossAccess: GlossAccessService,
  ) {}

  @Get(':id')
  async getGlossData(@GetUser() user: GlossEditor, @Param('id') id: string) {
    await this.glossAccess.assertCanViewGlossData(user, id);
    return this.glossDataService.getGlossData(id);
  }

  @Patch(':id/gloss')
  @Roles(Role.ADMIN)
  async updateGloss(@Param('id') id: string, @Body() data: UpdateGlossDto) {
    return this.glossDataService.updateGloss(id, data.gloss);
  }

  @Patch(':id/archive')
  @Roles(Role.ADMIN)
  async archiveGloss(@Param('id') id: string) {
    return this.glossDataService.archiveGloss(id);
  }

  @Patch(':id/unarchive')
  @Roles(Role.ADMIN)
  async unarchiveGloss(@Param('id') id: string) {
    return this.glossDataService.unarchiveGloss(id);
  }

  @Post(':id/relations')
  @Roles(Role.ADMIN)
  async createRelation(
    @Param('id') glossId: string,
    @Body() data: CreateRelationDto,
  ) {
    return this.glossDataService.createRelation(glossId, data.targetGlossId, data.relationType);
  }

  @Patch('relations/:relationId')
  @Roles(Role.ADMIN)
  async updateRelation(
    @Param('relationId') relationId: string,
    @Body() data: UpdateRelationDto,
  ) {
    return this.glossDataService.updateRelation(relationId, data.relationType);
  }

  @Delete('relations/:relationId')
  @Roles(Role.ADMIN)
  async deleteRelatedGloss(@Param('relationId') relationId: string) {
    return this.glossDataService.deleteRelatedGloss(relationId);
  }

  @Post(':id/minimal-pairs')
  @Roles(Role.ADMIN)
  async createMinimalPair(
    @Param('id') glossId: string,
    @Body() data: CreateMinimalPairDto,
  ) {
    return this.glossDataService.createMinimalPair(glossId, data.targetGlossId, data.distinction);
  }

  @Patch('minimal-pairs/:pairId')
  @Roles(Role.ADMIN)
  async updateMinimalPair(
    @Param('pairId') pairId: string,
    @Body() data: UpdateMinimalPairDto,
  ) {
    return this.glossDataService.updateMinimalPair(pairId, data.distinction);
  }

  @Delete('minimal-pairs/:pairId')
  @Roles(Role.ADMIN)
  async deleteMinimalPair(@Param('pairId') pairId: string) {
    return this.glossDataService.deleteMinimalPair(pairId);
  }

  @Patch('sign-videos/:signVideoId/priority')
  @Roles(Role.ADMIN)
  async updateSignVideoPriority(
    @Param('signVideoId') signVideoId: string,
    @Body() data: PriorityDto,
  ) {
    return this.glossDataService.updateSignVideoPriority(signVideoId, data.priority);
  }

  @Post(':glossDataId/sign-videos/reorder')
  @Roles(Role.ADMIN)
  async reorderSignVideos(
    @Param('glossDataId') glossDataId: string,
    @Body() data: ReorderSignVideosDto,
  ) {
    return this.glossDataService.reorderSignVideos(glossDataId, data.signVideoIds);
  }

  @Patch('videos/:videoId/priority')
  @Roles(Role.ADMIN)
  async updateVideoPriority(
    @Param('videoId') videoId: string,
    @Body() data: PriorityDto,
  ) {
    return this.glossDataService.updateVideoPriority(videoId, data.priority);
  }

  @Post('sign-videos/:signVideoId/videos/reorder')
  @Roles(Role.ADMIN)
  async reorderVideos(
    @Param('signVideoId') signVideoId: string,
    @Body() data: ReorderVideosDto,
  ) {
    return this.glossDataService.reorderVideos(signVideoId, data.videoIds);
  }

  @Put(':id/compound')
  @Roles(Role.ADMIN)
  async updateCompound(
    @Param('id') id: string,
    @Body() data: UpdateCompoundDto,
  ) {
    return this.glossDataService.updateCompound(id, data);
  }
}
