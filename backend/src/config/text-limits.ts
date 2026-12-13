// Upper bounds for free text so a single request cannot store megabytes in one field.
export const TEXT_LIMITS = {
  gloss: 100,
  title: 200,
  shortText: 500,
  translation: 500,
  longText: 5000,
  url: 2048,
} as const;
