import { DefinitionsService } from './definitions.service';
import { GLOSS_SEARCH_SYNC_EVENT } from '../typesense/types/gloss-index.type';

describe('DefinitionsService search sync', () => {
  let prisma: any;
  let events: { emit: jest.Mock };
  let service: DefinitionsService;

  beforeEach(() => {
    prisma = {
      glossData: { findUnique: jest.fn().mockResolvedValue({ id: 'g1', definitions: [{ id: 'd1', glossDataId: 'g1' }] }) },
      definition: {
        count: jest.fn().mockResolvedValue(1),
        create: jest.fn().mockResolvedValue({}),
        update: jest.fn().mockResolvedValue({}),
        delete: jest.fn().mockResolvedValue({}),
      },
    };
    events = { emit: jest.fn() };
    service = new DefinitionsService(prisma, { getGlossData: jest.fn() } as any, events as any);
  });

  it.each([
    ['createDefinition', (s: DefinitionsService) => s.createDefinition('g1', { definition: 'new' })],
    ['updateDefinition', (s: DefinitionsService) => s.updateDefinition('g1', 'd1', { definition: 'changed' })],
    ['deleteDefinition', (s: DefinitionsService) => s.deleteDefinition('g1', 'd1')],
  ])('%s asks for the gloss to be reindexed', async (_name, run) => {
    await run(service);
    expect(events.emit).toHaveBeenCalledWith(GLOSS_SEARCH_SYNC_EVENT, { glossDataId: 'g1' });
  });
});
