/** "Add" on Suggested Categories when something changed since the page opened (plan §8). */
import { afterEach, describe, expect, it } from 'vitest';

import { categorySeed } from '../testing/catalog-fixtures';
import {
  cid,
  DROP_MY_PETS,
  ids,
  MY_PETS,
  openSuggest,
  own,
  press,
  VET_AND_TRAVEL,
} from './suggested-categories-setup';

let app: Awaited<ReturnType<typeof openSuggest>>;
afterEach(async () => {
  app.database.tracker.stop();
  await app.storage.close();
});

describe('when something changed meanwhile (plan §8)', () => {
  it('the own "Pets" is deleted before the retry: nothing for it, the rest is added', async () => {
    app = await openSuggest([MY_PETS]);

    await app.refused(VET_AND_TRAVEL);
    await app.works(DROP_MY_PETS);
    await app.storageBack();

    expect(await app.named('Vet')).toEqual([]);
    expect(await app.named('Pets')).toEqual([]);
    expect(await app.subsOf('cat-travel')).toEqual(['Flights']);
  });

  it('the own "Pets" is deleted during the press: the count is what was added', async () => {
    app = await openSuggest([MY_PETS]);
    app.meanwhile(DROP_MY_PETS);

    const added = await app.add(VET_AND_TRAVEL);

    expect(added).toEqual({
      categoryIds: ['cat-travel'],
      subcategoryIds: ['cat-travel-flights'],
    });
    expect(await app.named('Vet')).toEqual([]);
  });

  it('another tab made a "Vet" first: it is not added twice, and not counted', async () => {
    app = await openSuggest([MY_PETS]);
    app.meanwhile(categorySeed([own('theirs', 'Vet', { parentId: cid('my-pets') })]));

    const added = await app.add(VET_AND_TRAVEL);

    expect(ids(await app.named('Vet'))).toEqual(['theirs']);
    expect(added).toEqual({
      categoryIds: ['cat-travel'],
      subcategoryIds: ['cat-travel-flights'],
    });
  });

  it('another tab made a "Travel" first: no second one, nothing under a missing one', async () => {
    app = await openSuggest();
    app.meanwhile(categorySeed([own('theirs', 'Travel')]));

    const added = await app.add(press(['cat-travel', 'cat-pets'], ['cat-travel-flights']));

    expect(ids(await app.named('Travel'))).toEqual(['theirs']);
    expect(added).toEqual({ categoryIds: ['cat-pets'], subcategoryIds: [] });
    const rows = await app.all();
    const orphans = rows.filter((c) => c.parentId !== null && !ids(rows).includes(c.parentId));
    expect(orphans).toEqual([]);
  });
});
