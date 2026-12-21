import { BadGatewayException, Injectable, Logger, NotFoundException } from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service';
import { videoDataPhonologyInclude } from '../phonology-values/phonology-video-data';
import { applySuggestions, buildConverterSegment, ConverterSegment, phonologyCodes } from './converter-payload';

export type EbmlVariant = 'original' | 'suggested';

export interface EbmlSegment {
  videoDataId: string | null;
  label: string;
  generated: unknown[] | null;
  warnings: string[];
}

const CONVERTER_TIMEOUT_MS = 30_000;

const videoDataInclude = {
  include: {
    ...videoDataPhonologyInclude,
    phonologyReviews: { select: { field: true, suggestion: { select: { code: true } } } },
  },
};
const firstSignVideo = {
  orderBy: [{ priority: 'asc' as const }, { id: 'asc' as const }],
  take: 1,
  select: { videoData: videoDataInclude },
};

type LoadedVideoData = Record<string, unknown> & {
  id: string;
  phonologyReviews: Array<{ field: Parameters<typeof applySuggestions>[1][number]['field']; suggestion: { code: string } | null }>;
};

interface ConverterResponse {
  segments?: Array<{ videoDataId: string; bml: unknown[]; warnings?: string[] }>;
}

@Injectable()
export class EbmlService {
  private readonly logger = new Logger(EbmlService.name);

  constructor(private readonly prisma: PrismaService) {}

  /**
   * eBML of a gloss, one segment per sign video, or per compound part in order. The
   * "suggested" variant first applies each review's suggested value.
   */
  async getGlossEbml(glossId: string, variant: EbmlVariant): Promise<{ segments: EbmlSegment[] }> {
    const parts = await this.loadSegments(glossId);
    const segments: EbmlSegment[] = [];
    const payload: ConverterSegment[] = [];
    const converted: EbmlSegment[] = [];

    for (const { label, videoData } of parts) {
      if (!videoData) {
        segments.push({ videoDataId: null, label, generated: null, warnings: ['no phonology to convert'] });
        continue;
      }
      let codes = phonologyCodes(videoData);
      if (variant === 'suggested') codes = applySuggestions(codes, videoData.phonologyReviews);
      const { segment, warnings } = buildConverterSegment(videoData.id, label, codes);
      const result: EbmlSegment = { videoDataId: videoData.id, label, generated: null, warnings };
      segments.push(result);
      converted.push(result);
      payload.push(segment);
    }

    if (payload.length) {
      // The converter answers one segment per request segment, in the same order.
      const results = await this.convert(glossId, payload);
      converted.forEach((segment, index) => {
        segment.generated = results[index]?.bml ?? null;
        segment.warnings.push(...(results[index]?.warnings ?? []));
      });
    }
    return { segments };
  }

  private async loadSegments(glossId: string): Promise<Array<{ label: string; videoData: LoadedVideoData | null }>> {
    const gloss = await this.prisma.glossData.findUnique({
      where: { id: glossId },
      select: {
        gloss: true,
        isCompound: true,
        glossVideos: { orderBy: [{ priority: 'asc' }, { id: 'asc' }], select: { videoData: videoDataInclude } },
        compoundParts: {
          orderBy: { position: 'asc' },
          select: {
            gloss: true,
            inlinePhonology: videoDataInclude,
            inlineSignVideo: { select: { videoData: videoDataInclude } },
            linkedGloss: { select: { gloss: true, glossVideos: firstSignVideo } },
          },
        },
      },
    });
    if (!gloss) throw new NotFoundException('Gloss not found');

    if (gloss.isCompound && gloss.compoundParts.length) {
      return gloss.compoundParts.map((part) => ({
        label: part.linkedGloss?.gloss ?? part.gloss,
        videoData: (part.inlinePhonology ??
          part.inlineSignVideo?.videoData ??
          part.linkedGloss?.glossVideos[0]?.videoData ??
          null) as LoadedVideoData | null,
      }));
    }
    return gloss.glossVideos.map((video) => ({ label: gloss.gloss, videoData: video.videoData as LoadedVideoData }));
  }

  private async convert(glossId: string, segments: ConverterSegment[]) {
    const baseUrl = process.env.EBML_CONVERTER_URL?.trim();
    if (!baseUrl) {
      this.logger.error(`ebml conversion failed gloss_id=${glossId} reason=EBML_CONVERTER_URL is not set`);
      throw new BadGatewayException('The eBML converter is not configured');
    }

    let response: Response;
    try {
      response = await fetch(`${baseUrl.replace(/\/+$/, '')}/convert`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ glossId, segments }),
        signal: AbortSignal.timeout(CONVERTER_TIMEOUT_MS),
      });
    } catch (error) {
      const reason = error instanceof Error ? `${error.name}: ${error.message}` : String(error);
      this.logger.error(`ebml conversion failed gloss_id=${glossId} reason=${reason}`);
      throw new BadGatewayException('The eBML converter is unreachable');
    }

    const body = await response.json().catch(() => null);
    if (!response.ok) {
      const detail = typeof body?.detail === 'string' ? body.detail : `HTTP ${response.status}`;
      this.logger.error(`ebml conversion failed gloss_id=${glossId} status=${response.status} detail=${detail}`);
      throw new BadGatewayException(`The eBML converter failed: ${detail}`);
    }

    return (body as ConverterResponse | null)?.segments ?? [];
  }
}
