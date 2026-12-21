import { Injectable, NotFoundException } from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service';
import { GlossStatus, Role } from '@prisma/client'
import { compoundPartsInclude } from './compound-include';
import { flattenPhonologyInTree, videoDataPhonologyInclude } from '../phonology-values/phonology-video-data';
import {
  glossReviewSelect,
  PhonologyReviewsService,
  toGlossReviewResponse,
} from '../phonology-reviews/phonology-reviews.service';

@Injectable()
export class GlossesService {
  constructor(
    private prisma: PrismaService,
    private phonologyReviews: PhonologyReviewsService,
  ) {}

  async getGlossById(id: string, viewer: { id: string; role: Role }) {
    const isAdmin = viewer.role === Role.ADMIN;
    const gloss = await this.prisma.glossData.findUnique({
      where: { id },
      include: {
        definitions: {
          orderBy: { priority: 'asc' },
          include: {
            definitionTranslations: true,
          },
        },
        examples: {
          include: {
            exampleTranslations: true,
          },
        },
        glossTranslations: true,
        compoundParts: compoundPartsInclude,
        glossVideos: {
          include: {
            videos: true,
            videoData: { include: videoDataPhonologyInclude },
          },
        },
        relationsAsSource: {
          include: {
            targetGloss: {
              include: {
                glossVideos: {
                  include: {
                    videos: true,
                    videoData: { include: videoDataPhonologyInclude },
                  },
                },
              },
            },
          },
          where: {
            targetGloss: {
              dictionaryEntry: {
                status: GlossStatus.PUBLISHED
              }
            },
          },
          omit: {
            id: true,
          },
        },
        relationsAsTarget: {
          include: {
            sourceGloss: {
              include: {
                glossVideos: {
                  include: {
                    videos: true,
                    videoData: { include: videoDataPhonologyInclude },
                  },
                },
              },
            },
          },
          ...(isAdmin
            ? {}
            : { where: { sourceGloss: { dictionaryEntry: { status: GlossStatus.PUBLISHED } } } }),
          omit: {
            id: true,
          },
        },
        minimalPairsAsSource: {
          include: {
            targetGloss: {
              include: {
                glossVideos: {
                  include: {
                    videos: true,
                    videoData: { include: videoDataPhonologyInclude },
                  },
                },
              },
            },
          },
          where: {
            targetGloss: {
              dictionaryEntry: {
                status: GlossStatus.PUBLISHED
              }
            },
          },
          omit: {
            id: true,
          },
        },
        dictionaryEntry: true,
        glossRequest: true,
      }
    });

    if (!gloss) {
      throw new NotFoundException(`Gloss with ID ${id} not found`);
    }
    if (!isAdmin && gloss.glossRequest?.creatorId !== viewer.id) {
      gloss.glossRequest = null;
    }

    return flattenPhonologyInTree(gloss);
  }
  /**
   * The gloss as SigneBML edits it: the current tables plus its phonology reviews. Reviews sit on
   * the gloss's own phonology records (sign videos and inline compound parts), not on linked glosses.
   */
  async getGlossDraft(id: string, viewer: { id: string; role: Role }) {
    const gloss = await this.getGlossById(id, viewer);
    const { reviewAccepted, reviewAcceptedAt, reviewAcceptedBy } = await this.prisma.glossData.findUniqueOrThrow({
      where: { id },
      select: glossReviewSelect,
    });

    const ownVideoData: Record<string, unknown>[] = [
      ...gloss.glossVideos.map((video) => video.videoData),
      ...gloss.compoundParts.flatMap((part) => [part.inlinePhonology, part.inlineSignVideo?.videoData]),
    ].filter((videoData): videoData is NonNullable<typeof videoData> => Boolean(videoData));
    const reviews = await this.phonologyReviews.findByVideoData(ownVideoData.map((videoData) => videoData.id as string));
    for (const videoData of ownVideoData) {
      videoData.reviews = reviews.get(videoData.id as string) ?? [];
    }

    return { ...gloss, review: toGlossReviewResponse({ reviewAccepted, reviewAcceptedAt, reviewAcceptedBy }) };
  }
}
