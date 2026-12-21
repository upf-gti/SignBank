export interface ImportIssue {
  gloss: string;
  fileName: string;
  field: string;
  value: string;
  message: string;
}

export interface ImportDuplicate {
  gloss: string;
  fileName: string;
  existingGlossId: string;
  reason: string;
}

export interface BulkImportResult {
  created: number;
  updated: number;
  stubsCreated: number;
  skipped: number;
  relationsCreated: number;
  reviewsDropped: number;
  errors: ImportIssue[];
  duplicates: ImportDuplicate[];
}

// Each request must stay well under the 20 MB nginx body limit and the backend file count limit.
export const MAX_FILES_PER_REQUEST = 100;
export const MAX_BYTES_PER_REQUEST = 10 * 1024 * 1024;

export function emptyImportResult(): BulkImportResult {
  return { created: 0, updated: 0, stubsCreated: 0, skipped: 0, relationsCreated: 0, reviewsDropped: 0, errors: [], duplicates: [] };
}

export function chunkFiles<T extends { size: number }>(
  files: T[],
  maxFiles = MAX_FILES_PER_REQUEST,
  maxBytes = MAX_BYTES_PER_REQUEST,
): T[][] {
  const chunks: T[][] = [];
  let current: T[] = [];
  let currentBytes = 0;
  for (const file of files) {
    if (current.length > 0 && (current.length >= maxFiles || currentBytes + file.size > maxBytes)) {
      chunks.push(current);
      current = [];
      currentBytes = 0;
    }
    current.push(file);
    currentBytes += file.size;
  }
  if (current.length > 0) chunks.push(current);
  return chunks;
}

export function mergeImportResult(target: BulkImportResult, source: BulkImportResult): void {
  target.created += source.created;
  target.updated += source.updated;
  target.stubsCreated += source.stubsCreated;
  target.skipped += source.skipped;
  target.relationsCreated += source.relationsCreated;
  target.reviewsDropped += source.reviewsDropped;
  target.errors.push(...source.errors);
  target.duplicates.push(...source.duplicates);
}
