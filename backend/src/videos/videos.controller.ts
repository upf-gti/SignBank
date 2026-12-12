import { BadRequestException, Controller, Post, Delete, UploadedFile, UseInterceptors, Body, Param, Get, Query, Req, Res, UseGuards } from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';
import { VideosService } from './videos.service';
import { diskStorage } from 'multer';
import { join } from 'path';
import { JwtGuard } from '../auth/guard/jwt.guard';
import { RolesGuard } from '../auth/guard/roles.guard';
import { Public } from '../auth/decorator/public.decorator';
import { GetUser } from '../auth/decorator/get-user.decorator';
import { GlossAccessService, GlossEditor } from '../gloss-access/gloss-access.service';
import { isStoredVideoPath, isUploadType, UPLOAD_EXTENSION_BY_MIME } from './video-files';
import { promises as fs } from 'fs';
import type { Request, Response } from 'express';

const UPLOAD_TMP_DIR = join(process.cwd(), 'uploads', 'tmp');

@Controller('videos')
@UseGuards(JwtGuard, RolesGuard)
export class VideosController {
  constructor(
    private readonly videosService: VideosService,
    private readonly glossAccess: GlossAccessService,
  ) {}

  @Public()
  @Get('drive/:fileId')
  async streamDriveVideo(
    @Param('fileId') fileId: string,
    @Query('resourceKey') resourceKey: string | undefined,
    @Req() req: Request,
    @Res() res: Response,
  ) {
    return this.videosService.streamDriveVideo(fileId, req, res, resourceKey);
  }

  @Post('upload')
  @UseInterceptors(
    FileInterceptor('video', {
      storage: diskStorage({
        destination: async (req, file, cb) => {
          try {
            await fs.mkdir(UPLOAD_TMP_DIR, { recursive: true });
            cb(null, UPLOAD_TMP_DIR);
          } catch (error) {
            cb(error as Error, UPLOAD_TMP_DIR);
          }
        },
        filename: (req, file, cb) => {
          cb(null, `${Date.now()}-${Math.round(Math.random() * 1e9)}`);
        },
      }),
      fileFilter: (req, file, cb) => {
        if (!UPLOAD_EXTENSION_BY_MIME[file.mimetype]) {
          return cb(new BadRequestException('Only MP4, WebM, and OGG video formats are supported.'), false);
        }
        cb(null, true);
      },
      limits: {
        fileSize: 1024 * 1024 * 20, // 20MB limit
      },
    }),
  )
  async uploadVideo(
    @UploadedFile() file: Express.Multer.File | undefined,
    @Body('type') type: string = 'gloss',
  ) {
    if (!file) {
      throw new BadRequestException('A video file is required');
    }
    if (!isUploadType(type)) {
      await fs.unlink(file.path).catch(() => undefined);
      throw new BadRequestException('type must be gloss, example or definition');
    }
    return this.videosService.uploadVideo(file, type);
  }

  @Delete(':videoUrl(*)')
  async deleteVideo(@GetUser() user: GlossEditor, @Param('videoUrl') videoUrl: string) {
    if (!isStoredVideoPath(videoUrl)) {
      throw new BadRequestException('Invalid video path');
    }
    await this.glossAccess.assertCanDeleteStoredVideo(user, videoUrl);
    return this.videosService.deleteVideo(videoUrl);
  }
}
