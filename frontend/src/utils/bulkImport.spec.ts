import { describe, expect, it } from 'vitest';
import { chunkFiles, emptyImportResult, mergeImportResult } from './bulkImport';

const file = (name: string, size: number) => ({ name, size });

describe('chunkFiles', () => {
  it('splits by file count', () => {
    const files = Array.from({ length: 5 }, (_, i) => file(`f${i}`, 1));
    expect(chunkFiles(files, 2, 100).map((chunk) => chunk.length)).toEqual([2, 2, 1]);
  });

  it('splits by total size without exceeding it', () => {
    const files = [file('a', 6), file('b', 4), file('c', 1), file('d', 9)];
    expect(chunkFiles(files, 10, 10).map((chunk) => chunk.map((f) => f.name))).toEqual([['a', 'b'], ['c', 'd']]);
  });

  it('keeps a file larger than the size limit in its own chunk', () => {
    const files = [file('a', 1), file('big', 50), file('b', 1)];
    expect(chunkFiles(files, 10, 10).map((chunk) => chunk.map((f) => f.name))).toEqual([['a'], ['big'], ['b']]);
  });

  it('returns no chunks for no files', () => {
    expect(chunkFiles([], 10, 10)).toEqual([]);
  });
});

describe('mergeImportResult', () => {
  it('adds counts and concatenates issues', () => {
    const total = emptyImportResult();
    mergeImportResult(total, {
      created: 1, updated: 2, stubsCreated: 3, skipped: 4, relationsCreated: 5, reviewsDropped: 2,
      errors: [{ gloss: 'A', fileName: 'a.json', field: 'x', value: '', message: 'bad' }],
      duplicates: [],
    });
    mergeImportResult(total, {
      created: 1, updated: 0, stubsCreated: 0, skipped: 1, relationsCreated: 0, reviewsDropped: 1,
      errors: [],
      duplicates: [{ gloss: 'B', fileName: 'b.json', existingGlossId: 'id', reason: 'exists' }],
    });
    expect(total).toMatchObject({ created: 2, updated: 2, stubsCreated: 3, skipped: 5, relationsCreated: 5, reviewsDropped: 3 });
    expect(total.errors).toHaveLength(1);
    expect(total.duplicates).toHaveLength(1);
  });
});
