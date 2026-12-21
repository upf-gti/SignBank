import { PhonologyDimension, PhonologyReviewField } from '@prisma/client';
import * as fs from 'fs';
import * as path from 'path';
import { phonologyCode } from '../phonology-values/phonology-video-data';

type Vocabulary = Partial<Record<PhonologyDimension, Record<string, string>>>;

function loadVocabulary(): Vocabulary {
  const candidates = [
    path.join(__dirname, 'converter-vocabulary.json'),
    path.join(process.cwd(), 'src/ebml/converter-vocabulary.json'),
    path.join(process.cwd(), 'dist/ebml/converter-vocabulary.json'),
  ];
  const found = candidates.find((candidate) => fs.existsSync(candidate));
  if (!found) {
    throw new Error(`converter-vocabulary.json not found. Tried: ${candidates.join(', ')}`);
  }
  return JSON.parse(fs.readFileSync(found, 'utf8'));
}

const vocabulary = loadVocabulary();

/** Phonology of one record as catalog codes, keyed by VideoData field. */
export type PhonologyCodes = Partial<Record<PhonologyReviewField, string | null>> & {
  repeatedMovement?: boolean;
  vocalization?: string;
  nonManualComponent?: string;
};

/** One segment of the converter's POST /convert body, in the fitxa field names it reads. */
export interface ConverterSegment {
  videoDataId: string;
  gloss: string;
  hands_number: string;
  config_id: string;
  config_change: string;
  articulators_relation: string;
  location: string;
  relative_orientation_movement: string;
  palm_orientation: string;
  orientation_change: string;
  contact_type: string;
  movement: string;
  movement_direction: string;
  movement_repetition: boolean;
  vocalization: string;
  non_manual: string;
}

type ConverterTextField = Exclude<keyof ConverterSegment, 'videoDataId' | 'gloss' | 'movement_repetition' | 'vocalization' | 'non_manual'>;

const SINGLE_FIELDS: Array<[ConverterTextField, PhonologyReviewField, PhonologyDimension]> = [
  ['hands_number', 'handedness', 'HANDEDNESS'],
  ['config_change', 'configurationChanges', 'CONFIGURATION_CHANGE'],
  ['location', 'location', 'LOCATION'],
  ['relative_orientation_movement', 'movementRelatedOrientation', 'MOVEMENT_RELATED_ORIENTATION'],
  ['palm_orientation', 'orientationRelatedToLocation', 'ORIENTATION_RELATED_TO_LOCATION'],
  ['orientation_change', 'orientationChange', 'ORIENTATION_CHANGE'],
  ['contact_type', 'contactType', 'CONTACT_TYPE'],
  ['movement', 'movementType', 'MOVEMENT_TYPE'],
  ['movement_direction', 'movementDirection', 'MOVEMENT_DIRECTION'],
];

const TWO_HAND_FIELDS: Array<[ConverterTextField, PhonologyReviewField, PhonologyReviewField, PhonologyDimension]> = [
  ['config_id', 'dominantConfiguration', 'nonDominantConfiguration', 'HAND_CONFIGURATION'],
  [
    'articulators_relation',
    'dominantRelationBetweenArticulators',
    'nonDominantRelationBetweenArticulators',
    'RELATION_BETWEEN_ARTICULATORS',
  ],
];

/** Reads catalog codes from a VideoData row loaded with its phonology relations. */
export function phonologyCodes(videoData: Record<string, unknown>): PhonologyCodes {
  const codes: PhonologyCodes = {
    repeatedMovement: Boolean(videoData.repeatedMovement),
    vocalization: typeof videoData.vocalization === 'string' ? videoData.vocalization : '',
    nonManualComponent: typeof videoData.nonManualComponent === 'string' ? videoData.nonManualComponent : '',
  };
  for (const field of Object.values(PhonologyReviewField)) {
    codes[field] = phonologyCode(videoData[field]) || null;
  }
  return codes;
}

/** Replaces each reviewed field that has a suggested value, for the "suggested" eBML variant. */
export function applySuggestions(
  codes: PhonologyCodes,
  reviews: Array<{ field: PhonologyReviewField; suggestion: { code: string } | null }>,
): PhonologyCodes {
  const next = { ...codes };
  for (const review of reviews) {
    if (review.suggestion) next[review.field] = review.suggestion.code;
  }
  return next;
}

/**
 * Builds a converter segment from catalog codes. An empty or EMPTY field is sent as an empty
 * string, which is how most fitxas leave it. A code with no converter wording is sent empty
 * too and reported in the warnings, never guessed.
 */
export function buildConverterSegment(
  videoDataId: string,
  label: string,
  codes: PhonologyCodes,
): { segment: ConverterSegment; warnings: string[] } {
  const warnings: string[] = [];
  const word = (field: PhonologyReviewField, dimension: PhonologyDimension): string => {
    const code = codes[field];
    if (!code || code === 'EMPTY') return '';
    const text = vocabulary[dimension]?.[code];
    if (!text) {
      warnings.push(`${field}: no converter wording for code ${code}`);
      return '';
    }
    return text;
  };

  const segment = {
    videoDataId,
    gloss: label,
    movement_repetition: Boolean(codes.repeatedMovement),
    vocalization: codes.vocalization ?? '',
    non_manual: codes.nonManualComponent ?? '',
  } as ConverterSegment;
  for (const [key, field, dimension] of SINGLE_FIELDS) {
    segment[key] = word(field, dimension);
  }
  for (const [key, dominant, nonDominant, dimension] of TWO_HAND_FIELDS) {
    const dominantText = word(dominant, dimension);
    const nonDominantText = word(nonDominant, dimension);
    segment[key] = nonDominantText ? `${dominantText} / ${nonDominantText}` : dominantText;
  }
  return { segment, warnings };
}
