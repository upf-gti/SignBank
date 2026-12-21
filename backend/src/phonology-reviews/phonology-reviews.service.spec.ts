import { BadRequestException, NotFoundException } from '@nestjs/common';
import { PhonologyDimension, PhonologyReviewField, Prisma } from '@prisma/client';
import { PhonologyReviewsService } from './phonology-reviews.service';

describe('PhonologyReviewsService', () => {
  let prisma: any;
  let service: PhonologyReviewsService;
  let eventEmitter: { emit: jest.Mock };

  beforeEach(() => {
    prisma = {
      videoData: { findUnique: jest.fn().mockResolvedValue({ id: 'vd1' }) },
      phonologyValue: { findUnique: jest.fn().mockResolvedValue({ id: 'pv1', active: true }) },
      phonologyReview: {
        upsert: jest.fn().mockImplementation(async ({ create }) => ({ id: 'r1', ...create })),
        deleteMany: jest.fn().mockResolvedValue({ count: 1 }),
      },
      glossData: { update: jest.fn().mockImplementation(async ({ data }) => ({ id: 'g1', ...data })) },
      signVideo: { findMany: jest.fn().mockResolvedValue([{ glossDataId: 'g1', compoundPartInline: null }]) },
      compoundPart: { findMany: jest.fn().mockResolvedValue([]) },
    };
    eventEmitter = { emit: jest.fn() };
    service = new PhonologyReviewsService(prisma, eventEmitter as any);
  });

  describe('flagField', () => {
    it('looks the suggestion up in the dimension of the reviewed field', async () => {
      await service.flagField(
        'vd1',
        PhonologyReviewField.nonDominantConfiguration,
        { suggestion: 'conf 5', notes: 'thumb out' },
        'u1',
      );

      expect(prisma.phonologyValue.findUnique).toHaveBeenCalledWith(
        expect.objectContaining({
          where: { dimension_code: { dimension: PhonologyDimension.HAND_CONFIGURATION, code: 'CONF_5' } },
        }),
      );
      expect(prisma.phonologyReview.upsert).toHaveBeenCalledWith(
        expect.objectContaining({
          where: { videoDataId_field: { videoDataId: 'vd1', field: 'nonDominantConfiguration' } },
          create: { videoDataId: 'vd1', field: 'nonDominantConfiguration', suggestionId: 'pv1', notes: 'thumb out', updatedById: 'u1' },
          update: { suggestionId: 'pv1', notes: 'thumb out', updatedById: 'u1' },
        }),
      );
    });

    it('flags a field without a suggestion', async () => {
      await service.flagField('vd1', PhonologyReviewField.location, { suggestion: null, notes: '' }, 'u1');

      expect(prisma.phonologyValue.findUnique).not.toHaveBeenCalled();
      expect(prisma.phonologyReview.upsert.mock.calls[0][0].update.suggestionId).toBeNull();
    });

    it('rejects a suggestion that is unknown in the field dimension or inactive', async () => {
      prisma.phonologyValue.findUnique.mockResolvedValueOnce(null);
      await expect(
        service.flagField('vd1', PhonologyReviewField.location, { suggestion: 'CONF_5', notes: '' }, 'u1'),
      ).rejects.toBeInstanceOf(BadRequestException);

      prisma.phonologyValue.findUnique.mockResolvedValueOnce({ id: 'pv2', active: false });
      await expect(
        service.flagField('vd1', PhonologyReviewField.location, { suggestion: 'CHIN', notes: '' }, 'u1'),
      ).rejects.toBeInstanceOf(BadRequestException);

      expect(prisma.phonologyReview.upsert).not.toHaveBeenCalled();
    });

    it('fails when the phonology record does not exist', async () => {
      prisma.videoData.findUnique.mockResolvedValue(null);

      await expect(
        service.flagField('missing', PhonologyReviewField.location, { suggestion: null, notes: '' }, 'u1'),
      ).rejects.toBeInstanceOf(NotFoundException);
      expect(prisma.phonologyReview.upsert).not.toHaveBeenCalled();
    });
  });

  it('clears a flagged field by removing its row', async () => {
    await service.clearField('vd1', PhonologyReviewField.location, 'u1');

    expect(prisma.phonologyReview.deleteMany).toHaveBeenCalledWith({ where: { videoDataId: 'vd1', field: 'location' } });
  });

  describe('search index', () => {
    it('reindexes every gloss that owns the reviewed record', async () => {
      prisma.signVideo.findMany.mockResolvedValue([
        { glossDataId: 'g1', compoundPartInline: null },
        { glossDataId: null, compoundPartInline: { glossDataId: 'g2' } },
      ]);
      prisma.compoundPart.findMany.mockResolvedValue([{ glossDataId: 'g3' }, { glossDataId: 'g1' }]);

      await service.flagField('vd1', PhonologyReviewField.location, { suggestion: null, notes: '' }, 'u1');

      expect(eventEmitter.emit.mock.calls).toEqual([
        ['gloss.search.sync', { glossDataId: 'g1' }],
        ['gloss.search.sync', { glossDataId: 'g2' }],
        ['gloss.search.sync', { glossDataId: 'g3' }],
      ]);
    });

    it('reindexes after a field is unflagged, and not when nothing was flagged', async () => {
      await service.clearField('vd1', PhonologyReviewField.location, 'u1');
      expect(eventEmitter.emit).toHaveBeenCalledWith('gloss.search.sync', { glossDataId: 'g1' });

      eventEmitter.emit.mockClear();
      prisma.phonologyReview.deleteMany.mockResolvedValue({ count: 0 });
      await service.clearField('vd1', PhonologyReviewField.location, 'u1');
      expect(eventEmitter.emit).not.toHaveBeenCalled();
    });

    it('reindexes a gloss when its accepted flag changes', async () => {
      await service.setGlossAccepted('g1', true, 'u1');

      expect(eventEmitter.emit).toHaveBeenCalledWith('gloss.search.sync', { glossDataId: 'g1' });
    });
  });

  describe('setGlossAccepted', () => {
    it('records who accepted the gloss and when', async () => {
      await service.setGlossAccepted('g1', true, 'u1');

      const { data } = prisma.glossData.update.mock.calls[0][0];
      expect(data).toMatchObject({ reviewAccepted: true, reviewAcceptedById: 'u1' });
      expect(data.reviewAcceptedAt).toBeInstanceOf(Date);
    });

    it('clears the reviewer when the gloss is no longer accepted', async () => {
      await service.setGlossAccepted('g1', false, 'u1');

      expect(prisma.glossData.update.mock.calls[0][0].data).toEqual({
        reviewAccepted: false,
        reviewAcceptedById: null,
        reviewAcceptedAt: null,
      });
    });

    it('fails when the gloss does not exist', async () => {
      prisma.glossData.update.mockRejectedValue(
        new Prisma.PrismaClientKnownRequestError('not found', { code: 'P2025', clientVersion: 'test' }),
      );

      await expect(service.setGlossAccepted('missing', true, 'u1')).rejects.toBeInstanceOf(NotFoundException);
    });
  });
});
