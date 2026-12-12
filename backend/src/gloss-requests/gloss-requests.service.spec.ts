import { NotFoundException } from '@nestjs/common';
import { Role } from '@prisma/client';
import { GlossRequestsService } from './gloss-requests.service';
import { publicUserSelect } from '../users/public-user.select';

describe('GlossRequestsService', () => {
  const owner = { id: 'owner', role: Role.USER };
  const other = { id: 'other', role: Role.USER };
  const admin = { id: 'admin', role: Role.ADMIN };

  let prisma: any;
  let service: GlossRequestsService;

  beforeEach(() => {
    prisma = {
      glossRequest: {
        findUnique: jest.fn().mockResolvedValue({ id: 'r1', creatorId: owner.id }),
        findMany: jest.fn().mockResolvedValue([]),
      },
    };
    service = new GlossRequestsService(prisma, { emit: jest.fn() } as any);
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
