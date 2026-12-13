import { Injectable, NotFoundException, ForbiddenException, BadRequestException, ConflictException, Logger } from '@nestjs/common';
import { VideosService } from '../videos/videos.service';
import { EventEmitter2 } from '@nestjs/event-emitter';
import { PrismaService } from '../prisma/prisma.service';
import { CreateGlossRequestDto } from './dto/create-gloss-request.dto';
import { DeclineGlossRequestDto } from './dto/decline-gloss-request.dto';
import { GlossStatus, Prisma, RequestStatus, Role } from '@prisma/client';
import { validateGlossRequest } from '../utils/gloss-validation';
import { GLOSS_SEARCH_SYNC_EVENT } from '../typesense/types/gloss-index.type';
import { flattenPhonologyInTree, videoDataPhonologyInclude } from '../phonology-values/phonology-video-data';
import { publicUserSelect } from '../users/public-user.select';

const requestedGlossDataInclude = {
  definitions: {
    orderBy: { priority: 'asc' as const },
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
  glossVideos: {
    include: {
      videos: true,
      videoData: { include: videoDataPhonologyInclude },
    },
  },
  minimalPairsAsSource: {
    include: {
      sourceGloss: { include: { glossVideos: true } },
      targetGloss: { include: { glossVideos: true } },
    },
  },
  relationsAsSource: {
    include: {
      targetGloss: { include: { glossVideos: true } },
    },
  },
  relationsAsTarget: {
    include: {
      sourceGloss: { include: { glossVideos: true } },
    },
  },
};

@Injectable()
export class GlossRequestsService {
  private readonly logger = new Logger(GlossRequestsService.name);

  constructor(
    private prisma: PrismaService,
    private eventEmitter: EventEmitter2,
    private videosService: VideosService,
  ) {}

  /** Moves the owner's denied request back to draft; the deny reason stays as context. */
  async reopenGlossRequest(id: string, userId: string) {
    const { count } = await this.prisma.glossRequest.updateMany({
      where: { id, creatorId: userId, status: RequestStatus.DENIED },
      data: { status: RequestStatus.NOT_COMPLETED },
    });
    if (count === 0) {
      await this.throwOwnRequestStatusError(id, userId, 'Only a declined request can be reopened');
    }
    return this.getGlossRequest(id, { id: userId, role: Role.USER });
  }

  /** Deletes the owner's draft, its gloss content and the video files it uploaded. */
  async deleteDraft(id: string, userId: string) {
    const request = await this.prisma.glossRequest.findUnique({
      where: { id },
      include: {
        requestedGlossData: {
          include: {
            glossVideos: { include: { videos: true } },
            examples: true,
            definitions: true,
            compoundParts: { include: { inlineSignVideo: { include: { videos: true } } } },
          },
        },
      },
    });
    if (!request || request.creatorId !== userId) {
      throw new NotFoundException('Gloss request not found');
    }
    if (request.status !== RequestStatus.NOT_COMPLETED) {
      throw new ConflictException('Only a draft that was never submitted can be deleted');
    }

    const glossData = request.requestedGlossData;
    const inlineSignVideos = glossData.compoundParts
      .map((part) => part.inlineSignVideo)
      .filter((signVideo): signVideo is NonNullable<typeof signVideo> => !!signVideo);
    const signVideos = [...glossData.glossVideos, ...inlineSignVideos];
    const videoDataIds = [
      ...signVideos.map((signVideo) => signVideo.videoDataId),
      ...glossData.compoundParts.map((part) => part.inlinePhonologyId).filter((id): id is string => !!id),
    ];
    const files = [
      ...signVideos.flatMap((signVideo) => signVideo.videos.map((video) => video.url)),
      ...glossData.examples.map((example) => example.exampleVideoURL),
      ...glossData.definitions.map((definition) => definition.videoDefinitionUrl),
    ].filter((url): url is string => !!url);

    // Deleting the gloss cascades to the request, its content and its sign videos.
    await this.prisma.$transaction([
      this.prisma.glossData.delete({ where: { id: glossData.id } }),
      this.prisma.signVideo.deleteMany({ where: { id: { in: inlineSignVideos.map((signVideo) => signVideo.id) } } }),
      this.prisma.videoData.deleteMany({ where: { id: { in: videoDataIds } } }),
    ]);

    await this.deleteFiles(files);
    return { deleted: true };
  }

  private async deleteFiles(urls: string[]) {
    const results = await Promise.allSettled(urls.map((url) => this.videosService.deleteVideo(url)));
    const failed = results.filter((result) => result.status === 'rejected').length;
    if (failed > 0) {
      this.logger.warn(`draft video cleanup left files behind failed_count=${failed} total=${urls.length}`);
    }
  }

  private async throwOwnRequestStatusError(id: string, userId: string, message: string): Promise<never> {
    const request = await this.prisma.glossRequest.findUnique({ where: { id } });
    if (!request || request.creatorId !== userId) {
      throw new NotFoundException('Gloss request not found');
    }
    throw new ConflictException(message);
  }

  async getAllPendingRequests() {
    return this.prisma.glossRequest.findMany({
      where: { status: RequestStatus.WAITING_FOR_APPROVAL },
      include: { creator: { select: publicUserSelect }, requestedGlossData: true },
    });
  }

  async getUserRequests(userId: string) {
    return this.prisma.glossRequest.findMany({
      where: { creatorId: userId },
      include: {
        creator: {
          select: publicUserSelect,
        },
        acceptedBy: {
          select: publicUserSelect,
        },
        deniedBy: {
          select: publicUserSelect,
        },
        requestedGlossData: {
          include: {
            definitions: true,
            examples: true,
            glossVideos: true,
          },
        },
      },
      orderBy: { createdAt: 'desc' },
    });
  }

  async getGlossRequest(id: string, viewer: { id: string; role: Role }) {
    const request = await this.prisma.glossRequest.findUnique({
      where: { id },
      include: {
        creator: { select: publicUserSelect },
        acceptedBy: { select: publicUserSelect },
        deniedBy: { select: publicUserSelect },
        requestedGlossData: { include: requestedGlossDataInclude },
      },
    });
    // 404 rather than 403 so request ids of other users cannot be probed.
    if (!request || (viewer.role !== Role.ADMIN && request.creatorId !== viewer.id)) {
      throw new NotFoundException('Gloss request not found');
    }
    if (viewer.role !== Role.ADMIN) {
      return flattenPhonologyInTree(request);
    }

    // Lets the reviewer notice that accepting would publish a second gloss with the same name.
    const samePublishedGlossCount = await this.prisma.dictionaryEntry.count({
      where: {
        status: GlossStatus.PUBLISHED,
        glossDataId: { not: request.requestedGlossDataId },
        glossData: { gloss: { equals: request.requestedGlossData.gloss, mode: 'insensitive' } },
      },
    });
    return { ...flattenPhonologyInTree(request), samePublishedGlossCount };
  }

  async createGlossRequest(userId: string, createGlossRequestDto: CreateGlossRequestDto) {
    const glossData = await this.prisma.glossData.create({
      data: {
        gloss: createGlossRequestDto.gloss,
        isCreatedFromRequest: true,
      },
    });

    return this.prisma.glossRequest.create({
      data: {
        creatorId: userId,
        requestedGlossDataId: glossData.id,
        status: RequestStatus.NOT_COMPLETED,
      },
      include: { creator: { select: publicUserSelect }, requestedGlossData: true },
    });
  }

  async acceptGlossRequest(id: string, userId: string) {
    const dictionaryEntry = await this.prisma.$transaction(async (tx) => {
      const request = await this.claimForReview(tx, id, {
        status: RequestStatus.ACCEPTED,
        acceptedById: userId,
      });

      await tx.glossRequest.update({
        where: { id },
        data: { glossId: request.requestedGlossDataId },
      });

      return tx.dictionaryEntry.create({
        data: {
          glossDataId: request.requestedGlossDataId,
          glossRequestId: id,
          isCreatedFromRequest: true,
          status: GlossStatus.PUBLISHED,
        },
      });
    });

    this.eventEmitter.emit(GLOSS_SEARCH_SYNC_EVENT, {
      glossDataId: dictionaryEntry.glossDataId,
    });
    return dictionaryEntry;
  }

  async declineGlossRequest(
    id: string,
    userId: string,
    declineGlossRequestDto: DeclineGlossRequestDto,
  ) {
    await this.prisma.$transaction((tx) =>
      this.claimForReview(tx, id, {
        status: RequestStatus.DENIED,
        deniedById: userId,
        denyReason: declineGlossRequestDto.denyReason,
      }),
    );

    return this.prisma.glossRequest.findUnique({
      where: { id },
      include: {
        creator: { select: publicUserSelect },
        deniedBy: { select: publicUserSelect },
        requestedGlossData: {
          include: {
            glossVideos: true,
            definitions: true,
            examples: true,
          },
        },
      },
    });
  }

  // The conditional update makes the status check and the change one atomic
  // step, so two reviewers acting at once cannot both succeed.
  private async claimForReview(
    tx: Prisma.TransactionClient,
    id: string,
    data: Prisma.GlossRequestUpdateManyMutationInput & { acceptedById?: string; deniedById?: string },
  ) {
    const { count } = await tx.glossRequest.updateMany({
      where: { id, status: RequestStatus.WAITING_FOR_APPROVAL },
      data,
    });

    const request = await tx.glossRequest.findUnique({ where: { id } });
    if (!request) {
      throw new NotFoundException('Gloss request not found');
    }
    if (count === 0) {
      throw new ConflictException(`This request is ${request.status} and is no longer waiting for review`);
    }
    return request;
  }

  async submitGlossRequest(id: string, userId: string) {
    const glossRequest = await this.prisma.glossRequest.findUnique({
      where: { id },
      include: {
        requestedGlossData: { include: requestedGlossDataInclude },
      },
    });

    if (!glossRequest) {
      throw new NotFoundException('Gloss request not found');
    }

    if (glossRequest.creatorId !== userId) {
      throw new ForbiddenException('You can only submit your own requests');
    }

    if (glossRequest.status !== RequestStatus.NOT_COMPLETED) {
      throw new BadRequestException('Request can only be submitted when it is not completed');
    }

    const validationErrors = validateGlossRequest(glossRequest);
    if (validationErrors.length > 0) {
      throw new BadRequestException({
        message: 'Gloss request validation failed',
        errors: validationErrors.map((error) => error.message),
      });
    }

    return flattenPhonologyInTree(
      await this.prisma.glossRequest.update({
        where: { id },
        data: { status: RequestStatus.WAITING_FOR_APPROVAL },
        include: {
          creator: { select: publicUserSelect },
          requestedGlossData: { include: requestedGlossDataInclude },
        },
      }),
    );
  }
}
