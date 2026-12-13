import { Injectable, HttpException, HttpStatus, BadRequestException, BadGatewayException, Logger } from '@nestjs/common';
import { createReadStream } from 'fs';
import { open, stat, unlink } from 'fs/promises';
import axios from 'axios';
import { basename } from 'path';
import { Readable } from 'stream';
import type { Request, Response } from 'express';
import { isDriveFileId, isGoogleDriveUrl } from './google-drive.util';
import { PrismaService } from '../prisma/prisma.service';
import { isStoredVideoPath, sniffVideoMime, UPLOAD_EXTENSION_BY_MIME, UploadType } from './video-files';

async function readHead(path: string, length: number): Promise<Buffer> {
  const handle = await open(path, 'r');
  try {
    const buffer = Buffer.alloc(length);
    const { bytesRead } = await handle.read(buffer, 0, length, 0);
    return buffer.subarray(0, bytesRead);
  } finally {
    await handle.close();
  }
}

function asHeaderString(value: unknown, fallback?: string): string | undefined {
  if (value == null || typeof value === 'boolean') {
    return fallback;
  }
  if (Array.isArray(value)) {
    return value.join(', ');
  }
  return String(value);
}

@Injectable()
export class VideosService {
  private readonly logger = new Logger(VideosService.name);
  private readonly dufsUrl = process.env.DUFS_URL || 'http://localhost:5000';

  private dufsAuth() {
    const username = process.env.DUFS_USER;
    const password = process.env.DUFS_PASSWORD;
    return username && password ? { username, password } : undefined;
  }

  // Drive ids confirmed to belong to SignBank content, cached for a few minutes.
  private readonly knownDriveFiles = new Map<string, number>();

  constructor(private readonly prisma: PrismaService) {
    if (!process.env.GOOGLE_DRIVE_API_KEY?.trim()) {
      console.warn(
        'GOOGLE_DRIVE_API_KEY is not set; Google Drive videos will not play',
      );
    }
  }

  async uploadVideo(file: Express.Multer.File, type: UploadType): Promise<{ url: string }> {
    try {
      const mime = sniffVideoMime(await readHead(file.path, 12));
      if (!mime || !UPLOAD_EXTENSION_BY_MIME[mime]) {
        throw new BadRequestException('The file is not an MP4, WebM or OGG video');
      }

      const baseDir = `${type}-videos`;
      const filename = `${basename(file.path)}${UPLOAD_EXTENSION_BY_MIME[mime]}`;
      const stats = await stat(file.path);

      try {
        await axios.put(`${this.dufsUrl}/${baseDir}/${filename}`, createReadStream(file.path), {
          auth: this.dufsAuth(),
          headers: {
            'Content-Type': mime,
            'Content-Length': stats.size,
          },
          maxBodyLength: Infinity,
          maxContentLength: Infinity,
        });
      } catch (error) {
        this.logger.error(`video upload to file server failed: ${(error as Error).message}`);
        throw new BadGatewayException('Failed to store the video');
      }

      return { url: `${baseDir}/${filename}` };
    } finally {
      await unlink(file.path).catch(() => undefined);
    }
  }

  async deleteVideo(videoUrl: string): Promise<void> {
    if (
      isGoogleDriveUrl(videoUrl) ||
      videoUrl.startsWith('http://') ||
      videoUrl.startsWith('https://')
    ) {
      return;
    }

    if (!isStoredVideoPath(videoUrl)) {
      throw new BadRequestException('Invalid video path');
    }

    try {
      await axios.delete(`${this.dufsUrl}/${videoUrl}`, { auth: this.dufsAuth() });
    } catch (error) {
      if (axios.isAxiosError(error) && error.response?.status === 404) return;
      this.logger.error(`video delete on file server failed: ${(error as Error).message}`);
      throw new BadGatewayException('Failed to delete video');
    }
  }

  // Without this the proxy would stream any public Drive file with our API key.
  async isKnownDriveFile(fileId: string): Promise<boolean> {
    const cachedUntil = this.knownDriveFiles.get(fileId);
    if (cachedUntil && cachedUntil > Date.now()) return true;

    const [videos, examples, definitions] = await Promise.all([
      this.prisma.video.count({ where: { url: { contains: fileId } } }),
      this.prisma.example.count({ where: { exampleVideoURL: { contains: fileId } } }),
      this.prisma.definition.count({ where: { videoDefinitionUrl: { contains: fileId } } }),
    ]);
    if (videos + examples + definitions === 0) return false;

    this.knownDriveFiles.set(fileId, Date.now() + 5 * 60 * 1000);
    return true;
  }

  async streamDriveVideo(
    fileId: string,
    req: Request,
    res: Response,
    resourceKey?: string,
  ): Promise<void> {
    if (!isDriveFileId(fileId)) {
      throw new HttpException('Invalid Google Drive file id', HttpStatus.BAD_REQUEST);
    }

    const apiKey = process.env.GOOGLE_DRIVE_API_KEY?.trim();
    if (!apiKey) {
      throw new HttpException(
        'GOOGLE_DRIVE_API_KEY is not configured',
        HttpStatus.SERVICE_UNAVAILABLE,
      );
    }

    if (!(await this.isKnownDriveFile(fileId))) {
      throw new HttpException('Video not found', HttpStatus.NOT_FOUND);
    }

    const driveUrl = new URL(
      `https://www.googleapis.com/drive/v3/files/${encodeURIComponent(fileId)}`,
    );
    driveUrl.searchParams.set('alt', 'media');
    driveUrl.searchParams.set('supportsAllDrives', 'true');
    driveUrl.searchParams.set('key', apiKey);

    const headers: Record<string, string> = {};
    const range = req.headers.range;
    if (typeof range === 'string' && range.length > 0) {
      headers.Range = range;
    }
    if (resourceKey) {
      headers['X-Goog-Drive-Resource-Keys'] = `${fileId}/${resourceKey}`;
    }

    try {
      const driveResponse = await axios.get(driveUrl.toString(), {
        headers,
        responseType: 'stream',
        timeout: 0,
        maxContentLength: Infinity,
        maxBodyLength: Infinity,
        validateStatus: (status) => status === 200 || status === 206,
      });

      res.status(driveResponse.status);
      res.setHeader(
        'Content-Type',
        asHeaderString(driveResponse.headers['content-type'], 'video/mp4')!,
      );
      res.setHeader('Accept-Ranges', 'bytes');
      res.setHeader('Cache-Control', 'public, max-age=3600');

      const contentLength = asHeaderString(driveResponse.headers['content-length']);
      if (contentLength) {
        res.setHeader('Content-Length', contentLength);
      }
      const contentRange = asHeaderString(driveResponse.headers['content-range']);
      if (contentRange) {
        res.setHeader('Content-Range', contentRange);
      }

      const stream = driveResponse.data as Readable;
      const abort = () => {
        stream.destroy();
      };
      req.on('close', abort);
      stream.on('error', abort);
      stream.pipe(res);
    } catch (error) {
      if (axios.isAxiosError(error)) {
        const status = error.response?.status;
        const data = error.response?.data;
        if (data instanceof Readable) {
          data.destroy();
        }

        if (status === 401 || status === 403) {
          throw new HttpException(
            'Google Drive denied access. Share the file with "Anyone with the link" and check GOOGLE_DRIVE_API_KEY.',
            HttpStatus.FORBIDDEN,
          );
        }
        if (status === 404) {
          throw new HttpException(
            'Google Drive file not found. Confirm the file id and that it is shared with "Anyone with the link".',
            HttpStatus.NOT_FOUND,
          );
        }
      }

      throw new HttpException(
        'Failed to fetch video from Google Drive',
        HttpStatus.BAD_GATEWAY,
      );
    }
  }
}
