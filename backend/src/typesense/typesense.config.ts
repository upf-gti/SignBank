import { CollectionCreateSchema } from 'typesense/lib/Typesense/Collections';

export const VIDEOS_COLLECTION_NAME = 'videos';

export const videosSchema: CollectionCreateSchema = {
  name: VIDEOS_COLLECTION_NAME,
  fields: [
    { name: 'id', type: 'string' },
    { name: 'glossId', type: 'string', facet: true },
    { name: 'gloss', type: 'string', facet: true, sort: true },
    { name: 'url', type: 'string' },
    { name: 'signVideoTitle', type: 'string', facet: true, sort: true },
    { name: 'isCompound', type: 'bool', facet: true, optional: true },
    { name: 'lexicalCategory', type: 'string', facet: true },
    { name: 'lexicalCategories', type: 'string[]', facet: true, optional: true },
    { name: 'description', type: 'string', facet: true },
    { name: 'translations', type: 'string[]', optional: true },
    { name: 'translations_ca', type: 'string[]', optional: true },
    { name: 'translations_es', type: 'string[]', optional: true },
    { name: 'translations_en', type: 'string[]', optional: true },
    { name: 'handedness', type: 'string', facet: true },
    { name: 'dominantConfiguration', type: 'string', facet: true },
    { name: 'nonDominantConfiguration', type: 'string', facet: true, optional: true },
    { name: 'dominantRelationBetweenArticulators', type: 'string', facet: true, optional: true },
    { name: 'nonDominantRelationBetweenArticulators', type: 'string', facet: true, optional: true },
    { name: 'configurationChanges', type: 'string', facet: true },
    { name: 'location', type: 'string', facet: true },
    { name: 'movementRelatedOrientation', type: 'string', facet: true },
    { name: 'orientationRelatedToLocation', type: 'string', facet: true },
    { name: 'orientationChange', type: 'string', facet: true },
    { name: 'contactType', type: 'string', facet: true },
    { name: 'movementType', type: 'string', facet: true },
    { name: 'movementDirection', type: 'string', facet: true },
    { name: 'vocalization', type: 'string', facet: true },
    { name: 'nonManualComponent', type: 'string', facet: true },
    { name: 'inicialization', type: 'string', facet: true },
    { name: 'repeatedMovement', type: 'bool', facet: true },
    // SigneBML review state: only editors and admins may see, filter or facet on it.
    { name: 'reviewAccepted', type: 'bool', facet: true, optional: true },
    { name: 'reviewedFields', type: 'string[]', facet: true, optional: true },
    { name: 'reviewState', type: 'string', facet: true, optional: true },
  ],
};
