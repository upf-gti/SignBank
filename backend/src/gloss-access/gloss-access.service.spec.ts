import { ForbiddenException, NotFoundException } from '@nestjs/common';
import { RequestStatus, Role } from '@prisma/client';
import { GlossAccessService } from './gloss-access.service';

describe('GlossAccessService', () => {
  const admin = { id: 'admin-1', role: Role.ADMIN };
  const user = { id: 'user-1', role: Role.USER };

  let prisma: any;
  let service: GlossAccessService;

  beforeEach(() => {
    prisma = {
      glossRequest: { findUnique: jest.fn() },
      definition: { findUnique: jest.fn() },
      definitionTranslation: { findUnique: jest.fn() },
      example: { findUnique: jest.fn() },
      exampleTranslation: { findUnique: jest.fn() },
      glossTranslation: { findUnique: jest.fn() },
      signVideo: { findUnique: jest.fn() },
      compoundPart: { findFirst: jest.fn() },
      video: { findMany: jest.fn().mockResolvedValue([]) },
      glossData: { findUnique: jest.fn() },
    };
    prisma.example.findMany = jest.fn().mockResolvedValue([]);
    prisma.definition.findMany = jest.fn().mockResolvedValue([]);
    service = new GlossAccessService(prisma);
  });

  describe('assertCanEditGlossData', () => {
    it('lets admins edit any gloss without checking requests', async () => {
      await expect(service.assertCanEditGlossData(admin, 'g1')).resolves.toBeUndefined();
      expect(prisma.glossRequest.findUnique).not.toHaveBeenCalled();
    });

    it('lets a user edit the gloss of their own draft request', async () => {
      prisma.glossRequest.findUnique.mockResolvedValue({
        creatorId: user.id,
        status: RequestStatus.NOT_COMPLETED,
      });
      await expect(service.assertCanEditGlossData(user, 'g1')).resolves.toBeUndefined();
    });

    it('forbids a user editing a gloss that is not from a request (published)', async () => {
      prisma.glossRequest.findUnique.mockResolvedValue(null);
      await expect(service.assertCanEditGlossData(user, 'g1')).rejects.toBeInstanceOf(ForbiddenException);
    });

    it("forbids a user editing another user's request", async () => {
      prisma.glossRequest.findUnique.mockResolvedValue({
        creatorId: 'someone-else',
        status: RequestStatus.NOT_COMPLETED,
      });
      await expect(service.assertCanEditGlossData(user, 'g1')).rejects.toBeInstanceOf(ForbiddenException);
    });

    it.each([
      RequestStatus.WAITING_FOR_APPROVAL,
      RequestStatus.ACCEPTED,
      RequestStatus.DENIED,
    ])('forbids a user editing their own request when it is %s', async (status) => {
      prisma.glossRequest.findUnique.mockResolvedValue({ creatorId: user.id, status });
      await expect(service.assertCanEditGlossData(user, 'g1')).rejects.toBeInstanceOf(ForbiddenException);
    });
  });

  describe('entity resolution', () => {
    beforeEach(() => {
      prisma.glossRequest.findUnique.mockResolvedValue({
        creatorId: user.id,
        status: RequestStatus.NOT_COMPLETED,
      });
    });

    it('checks the gloss that owns the definition', async () => {
      prisma.definition.findUnique.mockResolvedValue({ glossDataId: 'g-def' });
      await service.assertCanEditDefinition(user, 'd1');
      expect(prisma.glossRequest.findUnique).toHaveBeenCalledWith(
        expect.objectContaining({ where: { requestedGlossDataId: 'g-def' } }),
      );
    });

    it('checks the gloss that owns a definition translation', async () => {
      prisma.definitionTranslation.findUnique.mockResolvedValue({ definition: { glossDataId: 'g-dt' } });
      await service.assertCanEditDefinitionTranslation(user, 't1');
      expect(prisma.glossRequest.findUnique).toHaveBeenCalledWith(
        expect.objectContaining({ where: { requestedGlossDataId: 'g-dt' } }),
      );
    });

    it('checks the gloss that owns an example translation', async () => {
      prisma.exampleTranslation.findUnique.mockResolvedValue({ Example: { glossDataId: 'g-ex' } });
      await service.assertCanEditExampleTranslation(user, 't1');
      expect(prisma.glossRequest.findUnique).toHaveBeenCalledWith(
        expect.objectContaining({ where: { requestedGlossDataId: 'g-ex' } }),
      );
    });

    it('checks the compound gloss for an inline sign video', async () => {
      prisma.signVideo.findUnique.mockResolvedValue({ glossDataId: null });
      prisma.compoundPart.findFirst.mockResolvedValue({ glossDataId: 'g-compound' });
      await service.assertCanEditSignVideo(user, 'sv1');
      expect(prisma.glossRequest.findUnique).toHaveBeenCalledWith(
        expect.objectContaining({ where: { requestedGlossDataId: 'g-compound' } }),
      );
    });

    it.each([
      ['assertCanEditDefinition', 'definition'],
      ['assertCanEditExample', 'example'],
      ['assertCanEditGlossTranslation', 'glossTranslation'],
      ['assertCanEditSignVideo', 'signVideo'],
    ])('%s returns 404 for an unknown id', async (method, model) => {
      prisma[model].findUnique.mockResolvedValue(null);
      await expect((service as any)[method](user, 'missing')).rejects.toBeInstanceOf(NotFoundException);
    });
  });

  describe('assertCanDeleteStoredVideo', () => {
    it('lets admins delete any stored video', async () => {
      await expect(service.assertCanDeleteStoredVideo(admin, 'gloss-videos/a.mp4')).resolves.toBeUndefined();
      expect(prisma.video.findMany).not.toHaveBeenCalled();
    });

    it('lets a user delete an upload nothing references yet', async () => {
      await expect(service.assertCanDeleteStoredVideo(user, 'gloss-videos/a.mp4')).resolves.toBeUndefined();
    });

    it('lets a user delete a video used only by their own draft', async () => {
      prisma.example.findMany.mockResolvedValue([{ glossDataId: 'g-own' }]);
      prisma.glossRequest.findUnique.mockResolvedValue({ creatorId: user.id, status: RequestStatus.NOT_COMPLETED });
      await expect(service.assertCanDeleteStoredVideo(user, 'example-videos/a.mp4')).resolves.toBeUndefined();
    });

    it("forbids a user deleting a published gloss's video", async () => {
      prisma.video.findMany.mockResolvedValue([{ signVideoId: 'sv1' }]);
      prisma.signVideo.findUnique.mockResolvedValue({ glossDataId: 'g-published' });
      prisma.glossRequest.findUnique.mockResolvedValue(null);
      await expect(service.assertCanDeleteStoredVideo(user, 'gloss-videos/a.mp4')).rejects.toBeInstanceOf(ForbiddenException);
    });
  });

  describe('assertCanViewGlossData', () => {
    it('shows admins every gloss', async () => {
      await expect(service.assertCanViewGlossData(admin, 'g1')).resolves.toBeUndefined();
      expect(prisma.glossData.findUnique).not.toHaveBeenCalled();
    });

    it('shows users published glosses', async () => {
      prisma.glossData.findUnique.mockResolvedValue({ dictionaryEntry: { status: 'PUBLISHED' }, glossRequest: null });
      await expect(service.assertCanViewGlossData(user, 'g1')).resolves.toBeUndefined();
    });

    it('shows users the glosses of their own requests', async () => {
      prisma.glossData.findUnique.mockResolvedValue({ dictionaryEntry: null, glossRequest: { creatorId: user.id } });
      await expect(service.assertCanViewGlossData(user, 'g1')).resolves.toBeUndefined();
    });

    it.each([
      ['an archived gloss', { dictionaryEntry: { status: 'ARCHIVED' }, glossRequest: null }],
      ["another user's draft", { dictionaryEntry: null, glossRequest: { creatorId: 'someone-else' } }],
      ['a missing gloss', null],
    ])('hides %s with a 404', async (_label, gloss) => {
      prisma.glossData.findUnique.mockResolvedValue(gloss);
      await expect(service.assertCanViewGlossData(user, 'g1')).rejects.toBeInstanceOf(NotFoundException);
    });
  });
});
