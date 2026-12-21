import { BadGatewayException, Logger, NotFoundException } from '@nestjs/common';
import { EbmlService } from './ebml.service';

const phonology = (id: string, location: string, reviews: unknown[] = []) => ({
  id,
  handedness: { code: 'ONE' },
  location: { code: location },
  repeatedMovement: false,
  vocalization: '',
  nonManualComponent: '',
  phonologyReviews: reviews,
});

describe('EbmlService', () => {
  let prisma: any;
  let service: EbmlService;
  let fetchMock: jest.Mock;
  let errorLog: jest.SpyInstance;
  const originalFetch = global.fetch;

  beforeEach(() => {
    process.env.EBML_CONVERTER_URL = 'http://converter:8000/';
    prisma = { glossData: { findUnique: jest.fn() } };
    service = new EbmlService(prisma);
    fetchMock = jest.fn().mockImplementation(async (_url, init) => {
      const { segments } = JSON.parse(init.body);
      return {
        ok: true,
        status: 200,
        json: async () => ({
          segments: segments.map((s: any) => ({ videoDataId: s.videoDataId, bml: [{ location: s.location }], warnings: [] })),
        }),
      };
    });
    global.fetch = fetchMock;
    errorLog = jest.spyOn(Logger.prototype, 'error').mockImplementation(() => undefined);
  });

  afterEach(() => {
    errorLog.mockRestore();
    global.fetch = originalFetch;
    delete process.env.EBML_CONVERTER_URL;
  });

  const sentSegments = () => JSON.parse(fetchMock.mock.calls[0][1].body).segments;

  it('converts one segment per sign video, named after the gloss', async () => {
    prisma.glossData.findUnique.mockResolvedValue({
      gloss: 'CASA',
      isCompound: false,
      glossVideos: [{ videoData: phonology('vd1', 'NEUTRAL_SPACE') }],
      compoundParts: [],
    });

    const result = await service.getGlossEbml('g1', 'original');

    expect(fetchMock.mock.calls[0][0]).toBe('http://converter:8000/convert');
    expect(sentSegments()).toEqual([expect.objectContaining({ videoDataId: 'vd1', gloss: 'CASA', location: 'Espai neutre' })]);
    expect(result).toEqual({
      segments: [{ videoDataId: 'vd1', label: 'CASA', generated: [{ location: 'Espai neutre' }], warnings: [] }],
    });
  });

  it('converts compound parts in order, using a linked gloss first sign video', async () => {
    const shared = phonology('vd-shared', 'NEUTRAL_SPACE');
    prisma.glossData.findUnique.mockResolvedValue({
      gloss: 'BESSONS',
      isCompound: true,
      glossVideos: [],
      compoundParts: [
        { gloss: 'germa', inlinePhonology: null, inlineSignVideo: null, linkedGloss: { gloss: 'GERMÀ', glossVideos: [{ videoData: shared }] } },
        { gloss: 'DOS', inlinePhonology: phonology('vd2', 'WEAK_HAND_PALM'), inlineSignVideo: null, linkedGloss: null },
        { gloss: 'GERMÀ', inlinePhonology: null, inlineSignVideo: null, linkedGloss: { gloss: 'GERMÀ', glossVideos: [{ videoData: shared }] } },
        { gloss: 'BUIT', inlinePhonology: null, inlineSignVideo: null, linkedGloss: null },
      ],
    });

    const { segments } = await service.getGlossEbml('g1', 'original');

    expect(sentSegments().map((s: any) => s.gloss)).toEqual(['GERMÀ', 'DOS', 'GERMÀ']);
    expect(segments.map((s) => [s.label, s.generated])).toEqual([
      ['GERMÀ', [{ location: 'Espai neutre' }]],
      ['DOS', [{ location: 'Mà no-dominant: palmell' }]],
      ['GERMÀ', [{ location: 'Espai neutre' }]],
      ['BUIT', null],
    ]);
    expect(segments[3].warnings).toEqual(['no phonology to convert']);
  });

  it('applies suggested values only for the suggested variant', async () => {
    const reviewed = phonology('vd1', 'NEUTRAL_SPACE', [{ field: 'location', suggestion: { code: 'WEAK_HAND_PALM' } }]);
    prisma.glossData.findUnique.mockResolvedValue({ gloss: 'X', isCompound: false, glossVideos: [{ videoData: reviewed }], compoundParts: [] });

    await service.getGlossEbml('g1', 'original');
    await service.getGlossEbml('g1', 'suggested');

    expect(JSON.parse(fetchMock.mock.calls[0][1].body).segments[0].location).toBe('Espai neutre');
    expect(JSON.parse(fetchMock.mock.calls[1][1].body).segments[0].location).toBe('Mà no-dominant: palmell');
  });

  it('answers 404 for a missing gloss', async () => {
    prisma.glossData.findUnique.mockResolvedValue(null);
    await expect(service.getGlossEbml('g1', 'original')).rejects.toBeInstanceOf(NotFoundException);
  });

  describe('when the converter fails', () => {
    beforeEach(() => {
      prisma.glossData.findUnique.mockResolvedValue({
        gloss: 'X',
        isCompound: false,
        glossVideos: [{ videoData: phonology('vd1', 'NEUTRAL_SPACE') }],
        compoundParts: [],
      });
    });

    it('passes its error on as 502 and logs it once', async () => {
      fetchMock.mockResolvedValue({ ok: false, status: 422, json: async () => ({ detail: 'Segment vd1 (X) could not be converted' }) });

      await expect(service.getGlossEbml('g1', 'original')).rejects.toThrow(
        new BadGatewayException('The eBML converter failed: Segment vd1 (X) could not be converted'),
      );
      expect(errorLog).toHaveBeenCalledTimes(1);
    });

    it('answers 502 when it is unreachable', async () => {
      fetchMock.mockRejectedValue(new TypeError('fetch failed'));

      await expect(service.getGlossEbml('g1', 'original')).rejects.toBeInstanceOf(BadGatewayException);
      expect(errorLog).toHaveBeenCalledTimes(1);
    });

    it('answers 502 when no converter is configured', async () => {
      delete process.env.EBML_CONVERTER_URL;

      await expect(service.getGlossEbml('g1', 'original')).rejects.toBeInstanceOf(BadGatewayException);
      expect(fetchMock).not.toHaveBeenCalled();
    });
  });
});
