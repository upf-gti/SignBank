import { BadRequestException, Injectable, Logger, NotFoundException } from '@nestjs/common';
import { PhonologyReviewField, Prisma } from '@prisma/client';
import { PrismaService } from '../prisma/prisma.service';
import { FIELD_TO_DIMENSION, normalizePhonologyCode } from '../phonology-values/phonology-fields';

export interface PhonologyReviewInput {
  /** Catalog code of the suggested value, or null to flag the field without one. */
  suggestion: string | null;
  notes: string;
}

const reviewInclude = {
  suggestion: { select: { code: true, labelCa: true, labelEn: true, labelEs: true } },
  updatedBy: { select: { id: true, username: true } },
} satisfies Prisma.PhonologyReviewInclude;

type ReviewRow = Prisma.PhonologyReviewGetPayload<{ include: typeof reviewInclude }>;

export function toReviewResponse(review: ReviewRow) {
  return {
    field: review.field,
    suggestion: review.suggestion,
    notes: review.notes,
    updatedBy: review.updatedBy,
    updatedAt: review.updatedAt,
  };
}

export type PhonologyReviewResponse = ReturnType<typeof toReviewResponse>;

/** SigneBML phonology reviews: internal notes, never published, last save wins. */
@Injectable()
export class PhonologyReviewsService {
  private readonly logger = new Logger(PhonologyReviewsService.name);

  constructor(private readonly prisma: PrismaService) {}

  async flagField(videoDataId: string, field: PhonologyReviewField, input: PhonologyReviewInput, userId: string) {
    const videoData = await this.prisma.videoData.findUnique({ where: { id: videoDataId }, select: { id: true } });
    if (!videoData) {
      throw new NotFoundException('Phonology record not found');
    }
    const suggestionId = input.suggestion === null ? null : await this.resolveSuggestion(field, input.suggestion);
    const data = { suggestionId, notes: input.notes, updatedById: userId };

    const review = await this.prisma.phonologyReview.upsert({
      where: { videoDataId_field: { videoDataId, field } },
      create: { videoDataId, field, ...data },
      update: data,
      include: reviewInclude,
    });
    this.logger.log(`phonology review saved video_data_id=${videoDataId} field=${field} user_id=${userId}`);
    return toReviewResponse(review);
  }

  async clearField(videoDataId: string, field: PhonologyReviewField, userId: string) {
    const { count } = await this.prisma.phonologyReview.deleteMany({ where: { videoDataId, field } });
    if (count > 0) {
      this.logger.log(`phonology review cleared video_data_id=${videoDataId} field=${field} user_id=${userId}`);
    }
  }

  async setGlossAccepted(glossDataId: string, accepted: boolean, userId: string) {
    try {
      const gloss = await this.prisma.glossData.update({
        where: { id: glossDataId },
        data: {
          reviewAccepted: accepted,
          reviewAcceptedById: accepted ? userId : null,
          reviewAcceptedAt: accepted ? new Date() : null,
        },
        select: glossReviewSelect,
      });
      this.logger.log(`gloss review accepted set gloss_id=${glossDataId} accepted=${accepted} user_id=${userId}`);
      return toGlossReviewResponse(gloss);
    } catch (error) {
      if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2025') {
        throw new NotFoundException('Gloss not found');
      }
      throw error;
    }
  }

  /** Reviews of the given phonology records, grouped by record, in field order. */
  async findByVideoData(videoDataIds: string[]): Promise<Map<string, PhonologyReviewResponse[]>> {
    const byVideoData = new Map<string, PhonologyReviewResponse[]>();
    if (!videoDataIds.length) return byVideoData;

    const reviews = await this.prisma.phonologyReview.findMany({
      where: { videoDataId: { in: videoDataIds } },
      include: reviewInclude,
      orderBy: { field: 'asc' },
    });
    for (const review of reviews) {
      const list = byVideoData.get(review.videoDataId) ?? [];
      list.push(toReviewResponse(review));
      byVideoData.set(review.videoDataId, list);
    }
    return byVideoData;
  }

  private async resolveSuggestion(field: PhonologyReviewField, code: string): Promise<string> {
    const dimension = FIELD_TO_DIMENSION[field];
    const value = await this.prisma.phonologyValue.findUnique({
      where: { dimension_code: { dimension, code: normalizePhonologyCode(code) } },
      select: { id: true, active: true },
    });
    if (!value?.active) {
      throw new BadRequestException(`${code} is not an active ${dimension} value`);
    }
    return value.id;
  }
}

export const glossReviewSelect = {
  reviewAccepted: true,
  reviewAcceptedAt: true,
  reviewAcceptedBy: { select: { id: true, username: true } },
} satisfies Prisma.GlossDataSelect;

export function toGlossReviewResponse(gloss: Prisma.GlossDataGetPayload<{ select: typeof glossReviewSelect }>) {
  return {
    accepted: gloss.reviewAccepted,
    acceptedBy: gloss.reviewAcceptedBy,
    acceptedAt: gloss.reviewAcceptedAt,
  };
}
