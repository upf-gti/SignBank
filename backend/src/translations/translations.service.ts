import { Injectable, NotFoundException } from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service';
import { GlossDataService } from '../gloss-data/gloss-data.service';
import { CreateTranslationDto, UpdateTranslationDto } from './dto/translation.dto';
import { EventEmitter2 } from '@nestjs/event-emitter';
import { GLOSS_SEARCH_SYNC_EVENT } from '../typesense/types/gloss-index.type';

@Injectable()
export class TranslationsService {
  constructor(
    private prisma: PrismaService,
    private glossDataService: GlossDataService,
    private eventEmitter: EventEmitter2,
  ) {}

  // Gloss translations are searchable, so the gloss must be reindexed after each change.
  private notifySearchIndex(glossDataId: string) {
    this.eventEmitter.emit(GLOSS_SEARCH_SYNC_EVENT, { glossDataId });
  }

  async createGlossTranslation(glossDataId: string, data: CreateTranslationDto) {
    const glossData = await this.prisma.glossData.findUnique({
      where: { id: glossDataId },
    });

    if (!glossData) {
      throw new NotFoundException('GlossData not found');
    }

    await this.prisma.glossTranslation.create({
      data: {
        translation: data.translation,
        language: data.language,
        glossDataId,
      },
    });

    this.notifySearchIndex(glossDataId);
    return this.glossDataService.getGlossData(glossDataId);
  }

  async updateGlossTranslation(id: string, data: UpdateTranslationDto) {
    const translation = await this.prisma.glossTranslation.findUnique({
      where: { id },
      include: { glossData: true },
    });

    if (!translation) {
      throw new NotFoundException('Translation not found');
    }

    await this.prisma.glossTranslation.update({
      where: { id },
      data: {
        translation: data.translation,
        language: data.language,
      },
    });

    this.notifySearchIndex(translation.glossDataId);
    return this.glossDataService.getGlossData(translation.glossDataId);
  }

  async deleteGlossTranslation(id: string) {
    const translation = await this.prisma.glossTranslation.findUnique({
      where: { id },
      include: { glossData: true },
    });

    if (!translation) {
      throw new NotFoundException('Translation not found');
    }

    await this.prisma.glossTranslation.delete({
      where: { id },
    });

    this.notifySearchIndex(translation.glossDataId);
    return this.glossDataService.getGlossData(translation.glossDataId);
  }
}
