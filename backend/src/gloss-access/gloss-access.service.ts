import { ForbiddenException, Injectable, Logger, NotFoundException } from '@nestjs/common';
import { GlossStatus, RequestStatus, Role } from '@prisma/client';
import { PrismaService } from '../prisma/prisma.service';

export interface GlossEditor {
  id: string;
  role: Role;
}

// The gloss is always resolved from the entity being changed, never from a
// client-supplied gloss id, so a user cannot edit one gloss through another's URL.
@Injectable()
export class GlossAccessService {
  private readonly logger = new Logger(GlossAccessService.name);

  constructor(private readonly prisma: PrismaService) {}

  async assertCanEditGlossData(user: GlossEditor, glossDataId: string): Promise<void> {
    if (user.role === Role.ADMIN) return;

    const request = await this.prisma.glossRequest.findUnique({
      where: { requestedGlossDataId: glossDataId },
      select: { creatorId: true, status: true },
    });

    if (
      !request ||
      request.creatorId !== user.id ||
      request.status !== RequestStatus.NOT_COMPLETED
    ) {
      this.logger.warn(
        `gloss edit denied user_id=${user.id} gloss_data_id=${glossDataId}`,
      );
      throw new ForbiddenException('You cannot edit this gloss');
    }
  }

  // Users see published glosses and the glosses of their own requests; 404 hides the rest.
  async assertCanViewGlossData(user: GlossEditor, glossDataId: string): Promise<void> {
    if (user.role === Role.ADMIN) return;

    const gloss = await this.prisma.glossData.findUnique({
      where: { id: glossDataId },
      select: {
        dictionaryEntry: { select: { status: true } },
        glossRequest: { select: { creatorId: true } },
      },
    });

    const visible =
      gloss?.dictionaryEntry?.status === GlossStatus.PUBLISHED ||
      gloss?.glossRequest?.creatorId === user.id;
    if (!visible) throw new NotFoundException('Gloss not found');
  }

  async assertCanEditDefinition(user: GlossEditor, definitionId: string): Promise<void> {
    const definition = await this.prisma.definition.findUnique({
      where: { id: definitionId },
      select: { glossDataId: true },
    });
    if (!definition) throw new NotFoundException('Definition not found');
    await this.assertCanEditGlossData(user, definition.glossDataId);
  }

  async assertCanEditDefinitionTranslation(user: GlossEditor, translationId: string): Promise<void> {
    const translation = await this.prisma.definitionTranslation.findUnique({
      where: { id: translationId },
      select: { definition: { select: { glossDataId: true } } },
    });
    if (!translation) throw new NotFoundException('Translation not found');
    await this.assertCanEditGlossData(user, translation.definition.glossDataId);
  }

  async assertCanEditExample(user: GlossEditor, exampleId: string): Promise<void> {
    const example = await this.prisma.example.findUnique({
      where: { id: exampleId },
      select: { glossDataId: true },
    });
    if (!example) throw new NotFoundException('Example not found');
    await this.assertCanEditGlossData(user, example.glossDataId);
  }

  async assertCanEditExampleTranslation(user: GlossEditor, translationId: string): Promise<void> {
    const translation = await this.prisma.exampleTranslation.findUnique({
      where: { id: translationId },
      select: { Example: { select: { glossDataId: true } } },
    });
    if (!translation?.Example) throw new NotFoundException('Translation not found');
    await this.assertCanEditGlossData(user, translation.Example.glossDataId);
  }

  async assertCanEditGlossTranslation(user: GlossEditor, translationId: string): Promise<void> {
    const translation = await this.prisma.glossTranslation.findUnique({
      where: { id: translationId },
      select: { glossDataId: true },
    });
    if (!translation) throw new NotFoundException('Translation not found');
    await this.assertCanEditGlossData(user, translation.glossDataId);
  }

  // A file referenced by nothing is an abandoned upload, so anyone logged in may remove it.
  async assertCanDeleteStoredVideo(user: GlossEditor, path: string): Promise<void> {
    if (user.role === Role.ADMIN) return;

    const [videos, examples, definitions] = await Promise.all([
      this.prisma.video.findMany({ where: { url: path }, select: { signVideoId: true } }),
      this.prisma.example.findMany({ where: { exampleVideoURL: path }, select: { glossDataId: true } }),
      this.prisma.definition.findMany({ where: { videoDefinitionUrl: path }, select: { glossDataId: true } }),
    ]);

    for (const video of videos) {
      await this.assertCanEditSignVideo(user, video.signVideoId);
    }
    const glossDataIds = new Set([...examples, ...definitions].map((row) => row.glossDataId));
    for (const glossDataId of glossDataIds) {
      await this.assertCanEditGlossData(user, glossDataId);
    }
  }

  async assertCanEditSignVideo(user: GlossEditor, signVideoId: string): Promise<void> {
    const signVideo = await this.prisma.signVideo.findUnique({
      where: { id: signVideoId },
      select: { glossDataId: true },
    });
    if (!signVideo) throw new NotFoundException('Sign video not found');

    let glossDataId = signVideo.glossDataId;
    if (!glossDataId) {
      const compoundPart = await this.prisma.compoundPart.findFirst({
        where: { inlineSignVideoId: signVideoId },
        select: { glossDataId: true },
      });
      glossDataId = compoundPart?.glossDataId ?? null;
    }
    if (!glossDataId) throw new NotFoundException('Sign video not found');
    await this.assertCanEditGlossData(user, glossDataId);
  }
}
