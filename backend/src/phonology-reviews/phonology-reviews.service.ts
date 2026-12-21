import { BadRequestException, Injectable, Logger, NotFoundException } from '@nestjs/common';
import { PhonologyReviewField, Prisma } from '@prisma/client';
import { EventEmitter2 } from '@nestjs/event-emitter';
import { PrismaService } from '../prisma/prisma.service';
import { GLOSS_SEARCH_SYNC_EVENT } from '../typesense/types/gloss-index.type';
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

const reviewCopySelect = {
  field: true,
  suggestionId: true,
  notes: true,
  updatedById: true,
  updatedAt: true,
} satisfies Prisma.PhonologyReviewSelect;

type ReviewCopy = Prisma.PhonologyReviewGetPayload<{ select: typeof reviewCopySelect }>;

/** A gloss's reviews keyed by where their phonology record sits, so they survive a rebuild. */
export type GlossReviewSnapshot = Map<string, ReviewCopy[]>;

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

  constructor(
    private readonly prisma: PrismaService,
    private readonly eventEmitter: EventEmitter2,
  ) {}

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
    await this.reindexOwners(videoDataId);
    return toReviewResponse(review);
  }

  async clearField(videoDataId: string, field: PhonologyReviewField, userId: string) {
    const { count } = await this.prisma.phonologyReview.deleteMany({ where: { videoDataId, field } });
    if (count > 0) {
      this.logger.log(`phonology review cleared video_data_id=${videoDataId} field=${field} user_id=${userId}`);
      await this.reindexOwners(videoDataId);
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
      this.eventEmitter.emit(GLOSS_SEARCH_SYNC_EVENT, { glossDataId });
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

  /**
   * Copies a gloss's reviews before its phonology records are deleted and recreated, keyed by
   * sign video position (priority order) and compound part position.
   */
  async snapshotGlossReviews(glossDataId: string): Promise<GlossReviewSnapshot> {
    const keyByVideoData = new Map<string, string>();
    for (const [key, videoDataId] of await this.reviewPositions(glossDataId)) {
      keyByVideoData.set(videoDataId, key);
    }
    const snapshot: GlossReviewSnapshot = new Map();
    if (!keyByVideoData.size) return snapshot;

    const reviews = await this.prisma.phonologyReview.findMany({
      where: { videoDataId: { in: [...keyByVideoData.keys()] } },
      select: { ...reviewCopySelect, videoDataId: true },
    });
    for (const { videoDataId, ...review } of reviews) {
      const key = keyByVideoData.get(videoDataId)!;
      snapshot.set(key, [...(snapshot.get(key) ?? []), review]);
    }
    return snapshot;
  }

  /** Puts snapshot reviews back on the records now at the same positions. Returns how many were dropped. */
  async restoreGlossReviews(glossDataId: string, snapshot: GlossReviewSnapshot): Promise<number> {
    if (!snapshot.size) return 0;

    const positions = await this.reviewPositions(glossDataId);
    const data: Prisma.PhonologyReviewCreateManyInput[] = [];
    let dropped = 0;
    for (const [key, reviews] of snapshot) {
      const videoDataId = positions.get(key);
      if (!videoDataId) {
        dropped += reviews.length;
        continue;
      }
      data.push(...reviews.map((review) => ({ ...review, videoDataId })));
    }
    if (data.length) {
      await this.prisma.phonologyReview.createMany({ data, skipDuplicates: true });
    }

    if (dropped > 0) {
      this.logger.warn(`phonology reviews dropped on re-import gloss_id=${glossDataId} restored=${data.length} dropped=${dropped}`);
    } else {
      this.logger.log(`phonology reviews restored on re-import gloss_id=${glossDataId} restored=${data.length}`);
    }
    return dropped;
  }

  // The search index carries each gloss's review state, so the glosses that own the record are reindexed.
  private async reindexOwners(videoDataId: string) {
    const [signVideos, parts] = await Promise.all([
      this.prisma.signVideo.findMany({
        where: { videoDataId },
        select: { glossDataId: true, compoundPartInline: { select: { glossDataId: true } } },
      }),
      this.prisma.compoundPart.findMany({ where: { inlinePhonologyId: videoDataId }, select: { glossDataId: true } }),
    ]);
    const owners = new Set([
      ...signVideos.flatMap((video) => [video.glossDataId, video.compoundPartInline?.glossDataId]),
      ...parts.map((part) => part.glossDataId),
    ]);
    for (const glossDataId of owners) {
      if (glossDataId) this.eventEmitter.emit(GLOSS_SEARCH_SYNC_EVENT, { glossDataId });
    }
  }

  private async reviewPositions(glossDataId: string): Promise<Map<string, string>> {
    const [signVideos, parts] = await Promise.all([
      this.prisma.signVideo.findMany({
        where: { glossDataId },
        orderBy: [{ priority: 'asc' }, { id: 'asc' }],
        select: { videoDataId: true },
      }),
      this.prisma.compoundPart.findMany({
        where: { glossDataId },
        select: { position: true, inlinePhonologyId: true, inlineSignVideo: { select: { videoDataId: true } } },
      }),
    ]);

    const positions = new Map<string, string>();
    signVideos.forEach((video, index) => positions.set(`video:${index}`, video.videoDataId));
    for (const part of parts) {
      if (part.inlinePhonologyId) positions.set(`part:${part.position}:phonology`, part.inlinePhonologyId);
      if (part.inlineSignVideo) positions.set(`part:${part.position}:video`, part.inlineSignVideo.videoDataId);
    }
    return positions;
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
