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
    service = new GlossRequestsService(prisma, events as any);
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
});
