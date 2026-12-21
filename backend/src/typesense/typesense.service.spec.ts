import { TypesenseService } from './typesense.service';

const gloss = {
  id: 'g1',
  gloss: 'CASA',
  isCompound: false,
  definitions: [],
  glossTranslations: [],
  compoundParts: [],
  glossVideos: [{ title: 'CASA', videos: [{ url: 'casa.mp4' }], videoData: { handedness: { code: 'ONE' } } }],
} as any;

describe('TypesenseService review state', () => {
  let prisma: any;
  let service: TypesenseService;

  beforeEach(() => {
    prisma = { glossData: { findMany: jest.fn() }, phonologyReview: { findMany: jest.fn() } };
    service = new TypesenseService(prisma);
  });

  it('indexes a gloss with no reviews as none', () => {
    expect(service.buildGlossDocument(gloss)).toMatchObject({ reviewAccepted: false, reviewedFields: [], reviewState: 'none' });
  });

  it('indexes flagged fields, and accepted over flagged', () => {
    const fields = new Set(['location', 'handedness']);

    expect(service.buildGlossDocument(gloss, { accepted: false, fields })).toMatchObject({
      reviewAccepted: false,
      reviewedFields: ['handedness', 'location'],
      reviewState: 'flagged',
    });
    expect(service.buildGlossDocument(gloss, { accepted: true, fields })).toMatchObject({ reviewState: 'accepted' });
  });

  it('gives each review to the glosses that own its phonology record', async () => {
    prisma.glossData.findMany.mockResolvedValue([{ id: 'g3' }]);
    prisma.phonologyReview.findMany.mockResolvedValue([
      { field: 'location', videoData: { signVideo: [{ glossDataId: 'g1', compoundPartInline: null }], compoundPart: null } },
      { field: 'handedness', videoData: { signVideo: [], compoundPart: { glossDataId: 'g2' } } },
      {
        field: 'contactType',
        videoData: { signVideo: [{ glossDataId: null, compoundPartInline: { glossDataId: 'g2' } }], compoundPart: null },
      },
    ]);

    const summaries = await service.loadReviewSummaries(['g1', 'g2', 'g3']);

    expect(summaries.get('g1')).toEqual({ accepted: false, fields: new Set(['location']) });
    expect(summaries.get('g2')).toEqual({ accepted: false, fields: new Set(['handedness', 'contactType']) });
    expect(summaries.get('g3')).toEqual({ accepted: true, fields: new Set() });
  });
});
