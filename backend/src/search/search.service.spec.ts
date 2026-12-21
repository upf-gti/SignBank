import { ForbiddenException } from '@nestjs/common';
import { Role } from '@prisma/client';
import { SearchService } from './search.service';
import { referencedFields } from './dto/search.dto';

describe('SearchService', () => {
  let typesense: { search: jest.Mock };
  let service: SearchService;

  beforeEach(() => {
    typesense = { search: jest.fn().mockResolvedValue({ hits: [], page: 1, found: 0, facet_counts: [] }) };
    service = new SearchService(typesense as any);
  });

  it('lets editors and admins filter and facet on review state', async () => {
    for (const role of [Role.EDITOR, Role.ADMIN]) {
      await service.search({ query: '*', filter_by: "reviewState:='flagged'", facet_by: 'reviewedFields' }, role);
    }

    expect(typesense.search).toHaveBeenCalledTimes(2);
    expect(typesense.search.mock.calls[0][0]).toMatchObject({ filter_by: "reviewState:='flagged'", facet_by: 'reviewedFields' });
    expect(typesense.search.mock.calls[0][0].exclude_fields).toBeUndefined();
  });

  it('hides review state from regular users', async () => {
    await service.search({ query: 'casa' }, Role.USER);

    expect(typesense.search.mock.calls[0][0].exclude_fields).toBe('reviewAccepted,reviewedFields,reviewState');
  });

  it('forbids regular users to filter or facet on review state', async () => {
    await expect(service.search({ query: '*', filter_by: 'reviewAccepted:=true' }, Role.USER)).rejects.toBeInstanceOf(
      ForbiddenException,
    );
    await expect(service.search({ query: '*', facet_by: 'location,reviewedFields' }, Role.USER)).rejects.toBeInstanceOf(
      ForbiddenException,
    );
    expect(typesense.search).not.toHaveBeenCalled();
  });
});

describe('referencedFields', () => {
  it('lists the fields of filter clauses and facets once', () => {
    expect(
      referencedFields({ filter_by: "location:='CHIN' && reviewState:='flagged'", facet_by: 'reviewedFields, location' }),
    ).toEqual(['location', 'reviewState', 'reviewedFields']);
  });
});
