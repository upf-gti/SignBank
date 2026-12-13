import { TranslationsService } from './translations.service';
import { GLOSS_SEARCH_SYNC_EVENT } from '../typesense/types/gloss-index.type';

describe('TranslationsService search sync', () => {
  let events: { emit: jest.Mock };
  let service: TranslationsService;

  beforeEach(() => {
    const prisma = {
      glossData: { findUnique: jest.fn().mockResolvedValue({ id: 'g1' }) },
      glossTranslation: {
        findUnique: jest.fn().mockResolvedValue({ id: 't1', glossDataId: 'g1' }),
        create: jest.fn().mockResolvedValue({}),
        update: jest.fn().mockResolvedValue({}),
        delete: jest.fn().mockResolvedValue({}),
      },
    };
    events = { emit: jest.fn() };
    service = new TranslationsService(prisma as any, { getGlossData: jest.fn() } as any, events as any);
  });

  it.each([
    ['createGlossTranslation', (s: TranslationsService) => s.createGlossTranslation('g1', { translation: 'casa', language: 'SPANISH' })],
    ['updateGlossTranslation', (s: TranslationsService) => s.updateGlossTranslation('t1', { translation: 'hogar', language: 'SPANISH' })],
    ['deleteGlossTranslation', (s: TranslationsService) => s.deleteGlossTranslation('t1')],
  ])('%s asks for the gloss to be reindexed', async (_name, run) => {
    await run(service);
    expect(events.emit).toHaveBeenCalledWith(GLOSS_SEARCH_SYNC_EVENT, { glossDataId: 'g1' });
  });
});
