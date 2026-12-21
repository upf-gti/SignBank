import { Injectable, OnModuleInit, Logger } from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service';
import * as Typesense from 'typesense';
import { VIDEOS_COLLECTION_NAME, videosSchema } from './typesense.config';
import { GlossIndex, GlossReviewState } from './types/gloss-index.type';
import {
  GlossStatus,
  Language,
  Prisma,
} from '@prisma/client';
import { compoundPartsInclude } from '../glosses/compound-include';
import {
  resolveCompoundSearchPhonology,
  resolveCompoundSearchVideoUrl,
} from '../glosses/compound-phonology';
import {
  toSearchPhonology,
  videoDataPhonologyInclude,
} from '../phonology-values/phonology-video-data';

const glossIndexInclude = {
  definitions: {
    include: {
      definitionTranslations: true,
    },
    orderBy: { priority: 'asc' as const },
  },
  glossTranslations: true,
  compoundParts: compoundPartsInclude,
  glossVideos: {
    include: {
      videos: { orderBy: { priority: 'asc' as const } },
      videoData: { include: videoDataPhonologyInclude },
    },
    orderBy: { priority: 'asc' as const },
  },
} satisfies Prisma.GlossDataInclude;

type GlossDataForIndex = Prisma.GlossDataGetPayload<{
  include: typeof glossIndexInclude;
}>;

// Words in each language a user may type to find the sign.
function translationFields(glossData: GlossDataForIndex) {
  const byLanguage = (language: Language) =>
    glossData.glossTranslations
      .filter((translation) => translation.language === language)
      .map((translation) => translation.translation);
  return {
    translations: glossData.glossTranslations.map((translation) => translation.translation),
    translations_ca: byLanguage(Language.CATALAN),
    translations_es: byLanguage(Language.SPANISH),
    translations_en: byLanguage(Language.ENGLISH),
  };
}

/** Review state of one gloss: accepted, and the fields flagged on its own phonology records. */
export interface GlossReviewSummary {
  accepted: boolean;
  fields: Set<string>;
}

function reviewFields(summary: GlossReviewSummary | undefined) {
  const reviewAccepted = summary?.accepted ?? false;
  const reviewedFields = [...(summary?.fields ?? [])].sort();
  const reviewState: GlossReviewState = reviewAccepted ? 'accepted' : reviewedFields.length ? 'flagged' : 'none';
  return { reviewAccepted, reviewedFields, reviewState };
}

@Injectable()
export class TypesenseService implements OnModuleInit {
  private client: Typesense.Client;
  private readonly logger = new Logger(TypesenseService.name);

  constructor(private prisma: PrismaService) {
    this.client = new Typesense.Client({
      nodes: [{
        host: process.env.TYPESENSE_HOST || 'typesense',
        port: parseInt(process.env.TYPESENSE_PORT || '8108'),
        protocol: 'http',
      }],
      apiKey: process.env.TYPESENSE_API_KEY || 'xyz',
      connectionTimeoutSeconds: 2,
    });
  }

  async isHealthy(): Promise<boolean> {
    try {
      const health = await this.client.health.retrieve();
      return health.ok === true;
    } catch {
      return false;
    }
  }

  onModuleInit() {
    this.logger.log('Initializing Typesense service...');
    void this.bootstrapTypesense();
  }

  private async bootstrapTypesense() {
    try {
      await this.ensureCollectionExists();
      const result = await this.syncAllVideos();
      this.logger.log(
        `Initial Typesense sync completed: ${result.count} documents indexed`,
      );
    } catch (error) {
      this.logger.error(
        'Typesense bootstrap failed — app will continue without search index sync',
        error.stack,
      );
    }
  }

  async deleteDocument(documentId: string) {
    try {
      await this.client
        .collections(VIDEOS_COLLECTION_NAME)
        .documents(documentId)
        .delete();
    } catch (error) {
      if (error.httpStatus === 404) {
        return;
      }
      this.logger.error(`Failed to delete document ${documentId}:`, error.stack);
      throw error;
    }
  }

  async deleteDocumentsByGlossId(glossDataId: string) {
    await this.removeGlossFromIndex(glossDataId);
  }

  async removeGlossFromIndex(glossDataId: string) {
    try {
      await this.deleteDocument(glossDataId);

      const searchResults = await this.client
        .collections(VIDEOS_COLLECTION_NAME)
        .documents()
        .search({
          q: '*',
          filter_by: `glossId:=${glossDataId}`,
          per_page: 250,
        });

      await Promise.all(
        searchResults.hits.map((hit) =>
          this.deleteDocument((hit.document as { id: string }).id),
        ),
      );
    } catch (error) {
      this.logger.error(
        `Failed to remove gloss ${glossDataId} from index:`,
        error.stack,
      );
      throw error;
    }
  }

  async upsertDocument(document: GlossIndex) {
    try {
      await this.client
        .collections(VIDEOS_COLLECTION_NAME)
        .documents()
        .upsert(document);
    } catch (error) {
      this.logger.error(`Failed to upsert document ${document.id}:`, error.stack);
      throw error;
    }
  }

  buildGlossDocument(glossData: GlossDataForIndex, review?: GlossReviewSummary): GlossIndex | null {
    const primaryDefinition = glossData.definitions[0];
    const description = primaryDefinition?.definition ?? '';
    const lexicalCategories = [
      ...new Set(
        glossData.definitions
          .map((definition) => definition.lexicalCategory)
          .filter((category): category is NonNullable<typeof category> => Boolean(category)),
      ),
    ];

    if (glossData.isCompound && (glossData.compoundParts?.length ?? 0) > 0) {
      const videoData = resolveCompoundSearchPhonology(glossData);
      return {
        id: glossData.id,
        glossId: glossData.id,
        gloss: glossData.gloss,
        url: resolveCompoundSearchVideoUrl(glossData),
        signVideoTitle: glossData.gloss,
        isCompound: true,
        lexicalCategory: primaryDefinition?.lexicalCategory ?? lexicalCategories[0] ?? '',
        lexicalCategories,
        description,
        ...translationFields(glossData),
        ...toSearchPhonology(videoData),
        ...reviewFields(review),
      };
    }

    if (!glossData.glossVideos.length) {
      return null;
    }

    const primarySignVideo = glossData.glossVideos[0];
    const primaryVideo = primarySignVideo.videos[0];
    const videoData = primarySignVideo.videoData;

    return {
      id: glossData.id,
      glossId: glossData.id,
      gloss: glossData.gloss,
      url: primaryVideo?.url ?? '',
      signVideoTitle: primarySignVideo.title,
      isCompound: false,
      lexicalCategory: primaryDefinition?.lexicalCategory ?? lexicalCategories[0] ?? '',
      lexicalCategories,
      description,
      ...translationFields(glossData),
      ...toSearchPhonology(videoData),
      ...reviewFields(review),
    };
  }

  /** @deprecated Use buildGlossDocument */
  createVideoDocument(
    signVideo: GlossDataForIndex['glossVideos'][number],
    glossData: GlossDataForIndex,
  ): GlossIndex | null {
    return this.buildGlossDocument({
      ...glossData,
      glossVideos: [signVideo],
    });
  }

  async syncPublishedGloss(glossDataId: string) {
    const entry = await this.prisma.dictionaryEntry.findUnique({
      where: { glossDataId },
      include: {
        glossData: { include: glossIndexInclude },
      },
    });

    if (!entry || entry.status !== GlossStatus.PUBLISHED) {
      await this.removeGlossFromIndex(glossDataId);
      return { success: true, action: 'removed' as const };
    }

    const reviews = await this.loadReviewSummaries([glossDataId]);
    const document = this.buildGlossDocument(entry.glossData, reviews.get(glossDataId));
    if (!document) {
      await this.removeGlossFromIndex(glossDataId);
      return { success: true, action: 'removed' as const };
    }

    await this.upsertDocument(document);
    return { success: true, action: 'upserted' as const };
  }

  /**
   * Review state per gloss, for the given glosses or all of them. A review belongs to the gloss
   * that owns its phonology record: through a sign video, or an inline compound part.
   */
  async loadReviewSummaries(glossDataIds?: string[]): Promise<Map<string, GlossReviewSummary>> {
    const inGlosses = glossDataIds ? { in: glossDataIds } : undefined;
    const [accepted, reviews] = await Promise.all([
      this.prisma.glossData.findMany({
        where: { reviewAccepted: true, ...(inGlosses ? { id: inGlosses } : {}) },
        select: { id: true },
      }),
      this.prisma.phonologyReview.findMany({
        where: inGlosses
          ? {
              videoData: {
                OR: [
                  { signVideo: { some: { OR: [{ glossDataId: inGlosses }, { compoundPartInline: { glossDataId: inGlosses } }] } } },
                  { compoundPart: { glossDataId: inGlosses } },
                ],
              },
            }
          : undefined,
        select: {
          field: true,
          videoData: {
            select: {
              signVideo: { select: { glossDataId: true, compoundPartInline: { select: { glossDataId: true } } } },
              compoundPart: { select: { glossDataId: true } },
            },
          },
        },
      }),
    ]);

    const summaries = new Map<string, GlossReviewSummary>();
    const summary = (glossDataId: string) => {
      let found = summaries.get(glossDataId);
      if (!found) {
        found = { accepted: false, fields: new Set() };
        summaries.set(glossDataId, found);
      }
      return found;
    };
    for (const { id } of accepted) summary(id).accepted = true;
    for (const review of reviews) {
      const owners = [
        ...review.videoData.signVideo.flatMap((video) => [video.glossDataId, video.compoundPartInline?.glossDataId]),
        review.videoData.compoundPart?.glossDataId,
      ];
      for (const owner of new Set(owners)) {
        if (owner) summary(owner).fields.add(review.field);
      }
    }
    return summaries;
  }

  private getMissingSchemaFields(fields: { name: string }[]): string[] {
    const actualFieldNames = new Set(fields.map((field) => field.name));
    return videosSchema.fields
      .map((field) => field.name)
      .filter((name) => name !== 'id' && !actualFieldNames.has(name));
  }

  async ensureCollectionExists() {
    try {
      const collection = await this.client
        .collections(VIDEOS_COLLECTION_NAME)
        .retrieve();
      const missingFields = this.getMissingSchemaFields(collection.fields);

      if (missingFields.length === 0) {
        return {
          success: true,
          created: false,
          message: 'Collection already exists',
        };
      }

      this.logger.warn(
        `Typesense schema out of date (missing: ${missingFields.join(', ')}). Recreating collection...`,
      );
      await this.recreateCollection();
      return {
        success: true,
        created: true,
        message: 'Collection recreated due to schema changes',
      };
    } catch (error) {
      if (error.httpStatus !== 404) {
        this.logger.error('Error checking Typesense collection:', error.stack);
        throw error;
      }

      await this.client.collections().create(videosSchema);
      this.logger.log('Typesense collection created');
      return {
        success: true,
        created: true,
        message: 'Collection created successfully',
      };
    }
  }

  async recreateCollection() {
    try {
      try {
        await this.client.collections(VIDEOS_COLLECTION_NAME).delete();
      } catch (error) {
        if (error.httpStatus !== 404) {
          throw error;
        }
      }

      await this.client.collections().create(videosSchema);
      this.logger.warn('Typesense collection recreated (all documents removed)');
      return { success: true, message: 'Collection recreated successfully' };
    } catch (error) {
      this.logger.error('Error recreating Typesense collection:', error.stack);
      throw error;
    }
  }

  async initializeCollection() {
    return this.ensureCollectionExists();
  }

  async getCollectionStatus() {
    try {
      const collection = await this.client
        .collections(VIDEOS_COLLECTION_NAME)
        .retrieve();
      const stats = await this.client
        .collections(VIDEOS_COLLECTION_NAME)
        .documents()
        .search({ q: '*', filter_by: '' });

      return {
        name: collection.name,
        numberOfDocuments: collection.num_documents,
        numberOfFields: collection.fields.length,
        fields: collection.fields,
        lastUpdated: collection.created_at,
        totalHits: stats.found,
      };
    } catch (error) {
      this.logger.error('Error getting collection status:', error.stack);
      throw error;
    }
  }

  private async importDocuments(documents: GlossIndex[]) {
    for (const document of documents) {
      try {
        await this.upsertDocument(document);
      } catch (error) {
        this.logger.error(`Failed to process document ${document.id}:`, {
          error: error.message,
          document: JSON.stringify(document, null, 2),
        });
      }
    }
  }

  private async listIndexedDocumentIds(): Promise<string[]> {
    const ids: string[] = [];
    const perPage = 250;
    let page = 1;

    while (true) {
      const results = await this.client
        .collections(VIDEOS_COLLECTION_NAME)
        .documents()
        .search({
          q: '*',
          query_by: 'gloss',
          per_page: perPage,
          page,
        });

      const hits = results.hits ?? [];
      for (const hit of hits) {
        ids.push((hit.document as { id: string }).id);
      }

      if (hits.length < perPage) {
        break;
      }
      page++;
    }

    return ids;
  }

  private async removeOrphanedDocuments(validIds: Set<string>) {
    const indexedIds = await this.listIndexedDocumentIds();
    const orphanedIds = indexedIds.filter((id) => !validIds.has(id));

    if (orphanedIds.length === 0) {
      return 0;
    }

    await Promise.all(orphanedIds.map((id) => this.deleteDocument(id)));
    this.logger.log(`Removed ${orphanedIds.length} stale documents from search index`);
    return orphanedIds.length;
  }

  async syncAllVideos() {
    this.logger.log('Starting gloss search sync...');
    try {
      const dictionaryEntries = await this.prisma.dictionaryEntry.findMany({
        where: { status: GlossStatus.PUBLISHED },
        include: {
          glossData: { include: glossIndexInclude },
        },
      });

      const reviews = await this.loadReviewSummaries();
      const documents: GlossIndex[] = [];
      for (const entry of dictionaryEntries) {
        const document = this.buildGlossDocument(entry.glossData, reviews.get(entry.glossDataId));
        if (document) {
          documents.push(document);
        }
      }

      const validIds = new Set(documents.map((document) => document.id));
      await this.removeOrphanedDocuments(validIds);

      const BATCH_SIZE = 100;
      for (let i = 0; i < documents.length; i += BATCH_SIZE) {
        await this.importDocuments(documents.slice(i, i + BATCH_SIZE));
      }

      this.logger.log(`Sync completed: ${documents.length} glosses indexed`);
      return { success: true, count: documents.length };
    } catch (error) {
      this.logger.error('Error syncing to Typesense:', error);
      throw error;
    }
  }

  async search(searchParameters: {
    q?: string;
    query_by?: string;
    query_by_weights?: string;
    filter_by?: string;
    facet_by?: string;
    page?: number;
    per_page?: number;
    sort_by?: string;
    exclude_fields?: string;
  }) {
    try {
      const q = searchParameters.q?.trim() || '*';
      const defaultParams = {
        q,
        query_by:
          searchParameters.query_by ||
          'gloss,signVideoTitle,description,dominantConfiguration,nonDominantConfiguration,location,handedness,configurationChanges,dominantRelationBetweenArticulators,nonDominantRelationBetweenArticulators,movementRelatedOrientation,orientationRelatedToLocation,orientationChange,contactType,movementType,movementDirection',
        filter_by: searchParameters.filter_by || '',
        facet_by:
          searchParameters.facet_by ||
          'lexicalCategory,dominantConfiguration,nonDominantConfiguration,location,handedness,configurationChanges,dominantRelationBetweenArticulators,nonDominantRelationBetweenArticulators,movementRelatedOrientation,orientationRelatedToLocation,orientationChange,contactType,movementType,movementDirection,repeatedMovement,description,gloss,signVideoTitle',
        ...(searchParameters.query_by_weights ? { query_by_weights: searchParameters.query_by_weights } : {}),
        ...(searchParameters.exclude_fields ? { exclude_fields: searchParameters.exclude_fields } : {}),
        page: searchParameters.page || 1,
        per_page: searchParameters.per_page || 20,
        // Best match first when the user typed something; alphabetical when browsing.
        sort_by: searchParameters.sort_by || (q === '*' ? 'gloss:asc' : '_text_match:desc,gloss:asc'),
        prefix: true,
      };

      return await this.client
        .collections(VIDEOS_COLLECTION_NAME)
        .documents()
        .search(defaultParams as any);
    } catch (error) {
      this.logger.error('Error searching in Typesense:', error.stack);
      throw error;
    }
  }
}
