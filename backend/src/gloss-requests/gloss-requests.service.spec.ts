import { ConflictException, NotFoundException } from '@nestjs/common';
import { RequestStatus, Role } from '@prisma/client';
import { GlossRequestsService } from './gloss-requests.service';
import { publicUserSelect } from '../users/public-user.select';

describe('GlossRequestsService', () => {
  const owner = { id: 'owner', role: Role.USER };
  const other = { id: 'other', role: Role.USER };
  const admin = { id: 'admin', role: Role.ADMIN };

  let prisma: any;
  let events: { emit: jest.Mock };
  let videos: { deleteVideo: jest.Mock };
  let service: GlossRequestsService;

  beforeEach(() => {
    prisma = {
      glossRequest: {
        findUnique: jest.fn().mockResolvedValue({
          id: 'r1',
          creatorId: owner.id,
          requestedGlossDataId: 'g1',
          status: RequestStatus.WAITING_FOR_APPROVAL,
          requestedGlossData: { gloss: 'CASA' },
        }),
        findMany: jest.fn().mockResolvedValue([]),
        updateMany: jest.fn().mockResolvedValue({ count: 1 }),
        update: jest.fn().mockResolvedValue({}),
      },
      dictionaryEntry: {
        count: jest.fn().mockResolvedValue(0),
        create: jest.fn().mockImplementation(async ({ data }) => ({ id: 'e1', ...data })),
      },
    };
    prisma.$transaction = jest.fn((work: (tx: any) => unknown) => work(prisma));
    events = { emit: jest.fn() };
    videos = { deleteVideo: jest.fn().mockResolvedValue(undefined) };
    service = new GlossRequestsService(prisma, events as any, videos as any);
  });

  describe('getGlossRequest', () => {
    it('returns the request to its creator', async () => {
      await expect(service.getGlossRequest('r1', owner)).resolves.toMatchObject({ id: 'r1' });
    });

    it('returns any request to an admin', async () => {
      await expect(service.getGlossRequest('r1', admin)).resolves.toMatchObject({ id: 'r1' });
    });

    it("hides another user's request", async () => {
      await expect(service.getGlossRequest('r1', other)).rejects.toBeInstanceOf(NotFoundException);
    });

    it('returns 404 for an unknown request', async () => {
      prisma.glossRequest.findUnique.mockResolvedValue(null);
      await expect(service.getGlossRequest('missing', admin)).rejects.toBeInstanceOf(NotFoundException);
    });

    it('only selects public user fields', async () => {
      await service.getGlossRequest('r1', admin);
      const { include } = prisma.glossRequest.findUnique.mock.calls[0][0];
      for (const relation of ['creator', 'acceptedBy', 'deniedBy']) {
        expect(include[relation]).toEqual({ select: publicUserSelect });
      }
    });
  });

  it('tells admins how many published glosses share the name', async () => {
    prisma.dictionaryEntry.count.mockResolvedValue(2);
    await expect(service.getGlossRequest('r1', admin)).resolves.toMatchObject({ samePublishedGlossCount: 2 });
    await expect(service.getGlossRequest('r1', owner)).resolves.not.toHaveProperty('samePublishedGlossCount');
  });

  describe('review transitions', () => {
    it('accepts a waiting request, links it to the new dictionary entry and reindexes it', async () => {
      const entry = await service.acceptGlossRequest('r1', admin.id);

      expect(prisma.glossRequest.updateMany).toHaveBeenCalledWith({
        where: { id: 'r1', status: RequestStatus.WAITING_FOR_APPROVAL },
        data: { status: RequestStatus.ACCEPTED, acceptedById: admin.id },
      });
      expect(prisma.glossRequest.update).toHaveBeenCalledWith({ where: { id: 'r1' }, data: { glossId: 'g1' } });
      expect(entry).toMatchObject({ glossDataId: 'g1', glossRequestId: 'r1' });
      expect(events.emit).toHaveBeenCalled();
    });

    it.each([RequestStatus.NOT_COMPLETED, RequestStatus.ACCEPTED, RequestStatus.DENIED])(
      'refuses to accept or decline a %s request with 409 and changes nothing',
      async (status) => {
        prisma.glossRequest.updateMany.mockResolvedValue({ count: 0 });
        prisma.glossRequest.findUnique.mockResolvedValue({ id: 'r1', status, requestedGlossDataId: 'g1' });

        await expect(service.acceptGlossRequest('r1', admin.id)).rejects.toBeInstanceOf(ConflictException);
        await expect(service.declineGlossRequest('r1', admin.id, { denyReason: 'x' })).rejects.toBeInstanceOf(ConflictException);
        expect(prisma.dictionaryEntry.create).not.toHaveBeenCalled();
        expect(events.emit).not.toHaveBeenCalled();
      },
    );

    it('returns 404 when reviewing a request that does not exist', async () => {
      prisma.glossRequest.updateMany.mockResolvedValue({ count: 0 });
      prisma.glossRequest.findUnique.mockResolvedValue(null);
      await expect(service.acceptGlossRequest('missing', admin.id)).rejects.toBeInstanceOf(NotFoundException);
    });

    it('declines a waiting request with the reason', async () => {
      await service.declineGlossRequest('r1', admin.id, { denyReason: 'Video missing' });
      expect(prisma.glossRequest.updateMany).toHaveBeenCalledWith({
        where: { id: 'r1', status: RequestStatus.WAITING_FOR_APPROVAL },
        data: { status: RequestStatus.DENIED, deniedById: admin.id, denyReason: 'Video missing' },
      });
    });
  });

  it('only selects public user fields for pending requests', async () => {
    await service.getAllPendingRequests();
    const { include } = prisma.glossRequest.findMany.mock.calls[0][0];
    expect(include.creator).toEqual({ select: publicUserSelect });
  });

  it('never exposes secrets in the public user selection', () => {
    for (const secret of ['password', 'accessToken', 'refreshToken']) {
      expect(publicUserSelect).not.toHaveProperty(secret);
    }
  });

  describe('reopenGlossRequest', () => {
    it("moves the owner's denied request back to draft", async () => {
      await service.reopenGlossRequest('r1', owner.id);
      expect(prisma.glossRequest.updateMany).toHaveBeenCalledWith({
        where: { id: 'r1', creatorId: owner.id, status: RequestStatus.DENIED },
        data: { status: RequestStatus.NOT_COMPLETED },
      });
    });

    it('refuses a request that is not denied (409) or not yours (404)', async () => {
      prisma.glossRequest.updateMany.mockResolvedValue({ count: 0 });
      await expect(service.reopenGlossRequest('r1', owner.id)).rejects.toBeInstanceOf(ConflictException);
      await expect(service.reopenGlossRequest('r1', other.id)).rejects.toBeInstanceOf(NotFoundException);
    });
  });

  describe('deleteDraft', () => {
    const draft = (overrides: object = {}) => ({
      id: 'r1',
      creatorId: owner.id,
      status: RequestStatus.NOT_COMPLETED,
      requestedGlossData: {
        id: 'g1',
        glossVideos: [{ id: 'sv1', videoDataId: 'vd1', videos: [{ url: 'gloss-videos/a.mp4' }] }],
        examples: [{ exampleVideoURL: 'example-videos/b.mp4' }],
        definitions: [{ videoDefinitionUrl: null }],
        compoundParts: [],
      },
      ...overrides,
    });

    beforeEach(() => {
      prisma.glossData = { delete: jest.fn().mockReturnValue('delete-gloss') };
      prisma.signVideo = { deleteMany: jest.fn().mockReturnValue('delete-inline') };
      prisma.videoData = { deleteMany: jest.fn().mockReturnValue('delete-video-data') };
      prisma.$transaction = jest.fn().mockResolvedValue([]);
    });

    it('deletes the draft, its phonology rows and its uploaded files', async () => {
      prisma.glossRequest.findUnique.mockResolvedValue(draft());

      await expect(service.deleteDraft('r1', owner.id)).resolves.toEqual({ deleted: true });

      expect(prisma.glossData.delete).toHaveBeenCalledWith({ where: { id: 'g1' } });
      expect(prisma.videoData.deleteMany).toHaveBeenCalledWith({ where: { id: { in: ['vd1'] } } });
      expect(videos.deleteVideo.mock.calls.map(([url]) => url).sort()).toEqual(['example-videos/b.mp4', 'gloss-videos/a.mp4']);
    });

    it("hides other users' drafts (404) and refuses submitted requests (409)", async () => {
      prisma.glossRequest.findUnique.mockResolvedValue(draft());
      await expect(service.deleteDraft('r1', other.id)).rejects.toBeInstanceOf(NotFoundException);

      prisma.glossRequest.findUnique.mockResolvedValue(draft({ status: RequestStatus.WAITING_FOR_APPROVAL }));
      await expect(service.deleteDraft('r1', owner.id)).rejects.toBeInstanceOf(ConflictException);
      expect(prisma.$transaction).not.toHaveBeenCalled();
    });
  });
});
