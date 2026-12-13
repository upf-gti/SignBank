import { Controller, Get, Post, Delete, Body, Request, Param } from '@nestjs/common';
import { GlossRequestsService } from './gloss-requests.service';
import { Roles } from '../auth/decorator/roles.decorator';
import { Role } from '@prisma/client';
import { CreateGlossRequestDto } from './dto/create-gloss-request.dto';
import { DeclineGlossRequestDto } from './dto/decline-gloss-request.dto';

@Controller('gloss-requests')
export class GlossRequestsController {
  constructor(private readonly glossRequestsService: GlossRequestsService) {}

  @Get('pending')
  @Roles(Role.ADMIN)
  async getAllPendingRequests() {
    return this.glossRequestsService.getAllPendingRequests();
  }

  @Get('my-requests')
  async getUserRequests(@Request() req) {
    return this.glossRequestsService.getUserRequests(req.user.id);
  }

  @Get(':id')
  async getGlossRequest(@Request() req, @Param('id') id: string) {
    return this.glossRequestsService.getGlossRequest(id, req.user);
  }

  @Post()
  async createGlossRequest(
    @Request() req,
    @Body() createGlossRequestDto: CreateGlossRequestDto,
  ) {
    return this.glossRequestsService.createGlossRequest(
      req.user.id,
      createGlossRequestDto,
    );
  }

  @Post(':id/accept')
  @Roles(Role.ADMIN)
  async acceptGlossRequest(
    @Request() req,
    @Param('id') id: string,
  ) {
    return this.glossRequestsService.acceptGlossRequest(
      id,
      req.user.id,
    );
  }

  @Post(':id/decline')
  @Roles(Role.ADMIN)
  async declineGlossRequest(
    @Request() req,
    @Param('id') id: string,
    @Body() declineGlossRequestDto: DeclineGlossRequestDto,
  ) {
    return this.glossRequestsService.declineGlossRequest(
      id,
      req.user.id,
      declineGlossRequestDto,
    );
  }

  @Post(':id/reopen')
  async reopenGlossRequest(@Request() req, @Param('id') id: string) {
    return this.glossRequestsService.reopenGlossRequest(id, req.user.id);
  }

  @Delete(':id')
  async deleteDraft(@Request() req, @Param('id') id: string) {
    return this.glossRequestsService.deleteDraft(id, req.user.id);
  }

  @Post(':id/submit')
  async submitGlossRequest(
    @Request() req,
    @Param('id') id: string,
  ) {
    return this.glossRequestsService.submitGlossRequest(
      id,
      req.user.id,
    );
  }
} 