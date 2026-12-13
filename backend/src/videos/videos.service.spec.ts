import { BadRequestException, HttpException } from '@nestjs/common';
import { existsSync, writeFileSync } from 'fs';
import { tmpdir } from 'os';
import { join } from 'path';
import axios from 'axios';
import { VideosService } from './videos.service';

jest.mock('axios');
const mockedAxios = axios as jest.Mocked<typeof axios>;
const prisma = {
  video: { count: jest.fn() },
  example: { count: jest.fn() },
  definition: { count: jest.fn() },
};

describe('VideosService Drive streaming', () => {
  const originalApiKey = process.env.GOOGLE_DRIVE_API_KEY;
  let service: VideosService;

  beforeEach(() => {
    jest.resetAllMocks();
    mockedAxios.isAxiosError = axios.isAxiosError as typeof mockedAxios.isAxiosError;
    process.env.GOOGLE_DRIVE_API_KEY = 'test-key';
    service = new VideosService(prisma as any);
  });

  afterAll(() => {
    process.env.GOOGLE_DRIVE_API_KEY = originalApiKey;
  });

  it('does not delete Google Drive files from Dufs', async () => {
    await expect(
      service.deleteVideo(
        'https://drive.google.com/file/d/1f8YqJU_Lne5Az0o8gyAR1CAPKE3CbA8x/view?usp=sharing',
      ),
    ).resolves.toBeUndefined();
    expect(mockedAxios.delete).not.toHaveBeenCalled();
  });

  it('authenticates against Dufs when deleting a stored video', async () => {
    process.env.DUFS_USER = 'signbank';
    process.env.DUFS_PASSWORD = 'secret';
    mockedAxios.delete.mockResolvedValue({});

    await service.deleteVideo('gloss-videos/a.mp4');

    expect(mockedAxios.delete).toHaveBeenCalledWith(expect.stringContaining('/gloss-videos/a.mp4'), {
      auth: { username: 'signbank', password: 'secret' },
    });
    delete process.env.DUFS_USER;
    delete process.env.DUFS_PASSWORD;
  });

  it('rejects invalid Drive file ids', async () => {
    await expect(
      service.streamDriveVideo(
        '../nope',
        { headers: {}, on: jest.fn() } as never,
        {} as never,
      ),
    ).rejects.toBeInstanceOf(HttpException);
  });

  it('fails closed when the API key is missing', async () => {
    delete process.env.GOOGLE_DRIVE_API_KEY;
    service = new VideosService(prisma as any);

    try {
      await service.streamDriveVideo(
        '1f8YqJU_Lne5Az0o8gyAR1CAPKE3CbA8x',
        { headers: {}, on: jest.fn() } as never,
        {} as never,
      );
      throw new Error('expected streamDriveVideo to reject');
    } catch (error) {
      expect(error).toBeInstanceOf(HttpException);
      expect((error as HttpException).getStatus()).toBe(503);
    }
  });

  describe('isKnownDriveFile', () => {
    it('accepts ids referenced by stored videos and caches the answer', async () => {
      prisma.video.count.mockResolvedValue(1);
      prisma.example.count.mockResolvedValue(0);
      prisma.definition.count.mockResolvedValue(0);

      expect(await service.isKnownDriveFile('1f8YqJU_Lne5Az0o8gyAR1CAPKE3CbA8x')).toBe(true);
      expect(await service.isKnownDriveFile('1f8YqJU_Lne5Az0o8gyAR1CAPKE3CbA8x')).toBe(true);
      expect(prisma.video.count).toHaveBeenCalledTimes(1);
    });

    it('rejects ids nothing in SignBank references', async () => {
      prisma.video.count.mockResolvedValue(0);
      prisma.example.count.mockResolvedValue(0);
      prisma.definition.count.mockResolvedValue(0);

      expect(await service.isKnownDriveFile('someoneElsesPublicFile1')).toBe(false);
    });
  });

  describe('uploadVideo', () => {
    const tmpFile = (content: Buffer) => {
      const path = join(tmpdir(), `sb-upload-${Date.now()}-${Math.random()}`);
      writeFileSync(path, content);
      return { path, mimetype: 'video/mp4' } as Express.Multer.File;
    };

    it('stores a real mp4 with an extension taken from its content', async () => {
      mockedAxios.put.mockImplementation(async (_url, body: any) => {
        await new Promise((resolve) => body.on('close', resolve).resume());
        return {};
      });
      const file = tmpFile(Buffer.concat([Buffer.from([0, 0, 0, 0x18]), Buffer.from('ftypmp42')]));

      const result = await service.uploadVideo(file, 'definition');

      expect(result.url).toMatch(new RegExp('^definition-videos/[^/]+[.]mp4$'));
      expect(existsSync(file.path)).toBe(false);
    });

    it('rejects an HTML file labelled as video and removes the temp file', async () => {
      const file = tmpFile(Buffer.from('<html><script>alert(1)</script></html>'));

      await expect(service.uploadVideo(file, 'gloss')).rejects.toBeInstanceOf(BadRequestException);
      expect(mockedAxios.put).not.toHaveBeenCalled();
      expect(existsSync(file.path)).toBe(false);
    });
  });

  it('refuses to delete paths outside the video folders', async () => {
    await expect(service.deleteVideo('gloss-videos')).rejects.toBeInstanceOf(BadRequestException);
    await expect(service.deleteVideo('../x.mp4')).rejects.toBeInstanceOf(BadRequestException);
    expect(mockedAxios.delete).not.toHaveBeenCalled();
  });
});
