import 'reflect-metadata';
import { plainToInstance } from 'class-transformer';
import { validate } from 'class-validator';
import { SearchQueryDto } from './search.dto';

const errorsFor = async (input: object) =>
  (await validate(plainToInstance(SearchQueryDto, input))).map((error) => error.property);

describe('SearchQueryDto', () => {
  it('accepts what the search page sends', async () => {
    expect(
      await errorsFor({
        query: 'casa',
        page: '1',
        limit: '24',
        filter_by: "handedness:='ONE_HANDED' && location:='FOREHEAD' && repeatedMovement:=true",
        facet_by: 'lexicalCategory,handedness,dominantConfiguration',
      }),
    ).toEqual([]);
  });

  it.each([
    ['an unknown filter field', { filter_by: "password:='x'" }],
    ['an injected operator', { filter_by: "handedness:='A' || gloss:='B'" }],
    ['a quote breaking out of the value', { filter_by: "handedness:='A'' && x:='" }],
    ['an unknown facet', { facet_by: 'gloss,secret' }],
    ['a huge page size', { limit: '5000' }],
    ['an oversized query', { query: 'a'.repeat(201) }],
  ])('rejects %s', async (_label, extra) => {
    expect((await errorsFor({ query: '*', ...extra })).length).toBeGreaterThan(0);
  });
});
