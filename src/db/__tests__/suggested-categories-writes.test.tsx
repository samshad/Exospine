/** What is stored after "Add" on Suggested Categories (R31, R32, plan §8). */
import { act } from '@testing-library/react';
import { afterEach, describe, expect, it } from 'vitest';

import { UncheckedSaveError } from '@/shared/lib/retrying-save';
import { createEntryStatement } from '../repositories/entries-repository';
import { budgetStatement, testBudget } from '../testing/budget-fixture';
import { savedTitleSeed, testSavedTitle } from '../testing/catalog-fixtures';
import { testEntry } from '../testing/entry-fixture';
import { loanStatement, testLoan } from '../testing/loan-fixture';
import {
  ALL_TRAVEL,
  cid,
  ids,
  MY_PETS,
  openSuggest,
  own,
  press,
  TRAVEL,
  TRAVEL_DELETE_MARKER,
  TRAVEL_PICKED,
  TRAVEL_SUBS,
  VET_AND_TRAVEL,
} from './suggested-categories-setup';

let app: Awaited<ReturnType<typeof openSuggest>>;
afterEach(async () => {
  app.database.tracker.stop();
  await app.storage.close();
});

const travelOnce = async () => {
  expect(ids(await app.named('Travel'))).toEqual(['cat-travel']);
  expect(await app.subsOf('cat-travel')).toEqual(TRAVEL_PICKED);
};

describe('"Add" stores what was ticked (R31, R32)', () => {
  it('a new Category and its ticked Subcategories are there, with built-in ids', async () => {
    app = await openSuggest();

    const added = await app.add(TRAVEL);

    expect(added.categoryIds).toEqual(['cat-travel']);
    expect(added.subcategoryIds).toHaveLength(3);
    expect(await app.named('Travel')).toMatchObject([
      { id: 'cat-travel', kind: 'expense', parentId: null, icon: 'Plane', isArchived: false },
    ]);
    expect(await app.subsOf('cat-travel')).toEqual(TRAVEL_PICKED);
    expect(ids(await app.named('Flights'))).toEqual(['cat-travel-flights']);
  });

  it('added ones stand at the end of their list', async () => {
    const health = { parentId: cid('cat-health') };
    app = await openSuggest([own('my-gym', 'Gym', health), own('my-yoga', 'Yoga', health)]);

    await app.add(press(['cat-car', 'cat-health'], ['cat-health-doctor']));

    const mains = (await app.all()).filter((c) => c.parentId === null && c.kind === 'expense');
    expect(mains.at(-1)?.name).toBe('Car');
    expect(await app.subsOf('cat-health')).toEqual(['Gym', 'Yoga', 'Doctor']);
    expect(ids(await app.named('Doctor'))).toEqual(['cat-health-doctor']);
  });

  it('a Subcategory for an own "Pets" stands under it, with an id that is not the built-in one', async () => {
    app = await openSuggest([MY_PETS]);

    await app.add(press(['cat-pets'], ['cat-pets-vet']));

    expect(await app.named('Vet')).toMatchObject([
      { id: 'random-cat-pets-vet', parentId: 'my-pets', kind: 'expense' },
    ]);
    expect(ids(await app.named('Pets'))).toEqual(['my-pets']);
    expect(await app.subsOf('cat-pets')).toEqual([]);
  });

  it('added rows are stamped as changed, not as untouched', async () => {
    app = await openSuggest();

    await app.add(TRAVEL);

    const rows = await app.storage.query<{ created_at: number; updated_at: number }>(
      "SELECT created_at, updated_at FROM categories WHERE id LIKE 'cat-travel%'",
    );
    expect(rows).toHaveLength(4);
    for (const row of rows) expect(row.updated_at).toBe(row.created_at + 1);
  });

  it('one deleted before is stamped above its Delete Marker', async () => {
    app = await openSuggest([], TRAVEL_DELETE_MARKER);

    await app.add(TRAVEL);

    const rows = await app.storage.query<{ updated_at: number }>(
      "SELECT updated_at FROM categories WHERE id = 'cat-travel'",
    );
    expect(rows).toEqual([{ updated_at: 9000000000001 }]);
  });

  it('an archived one stays archived and gets nothing, even if the page still sent it', async () => {
    app = await openSuggest([own('my-pets', 'Pets', { isArchived: true })]);

    const added = await app.add(press(['cat-pets'], ['cat-pets-vet']));

    expect(added).toEqual({ categoryIds: [], subcategoryIds: [] });
    expect(await app.named('Pets')).toMatchObject([{ id: 'my-pets', isArchived: true }]);
    expect(await app.named('Vet')).toEqual([]);
  });

  it('no Entry, Budget, Loan or Saved Title changes', async () => {
    app = await openSuggest(
      [MY_PETS],
      createEntryStatement(testEntry({ categoryId: cid('my-pets') })),
      budgetStatement(testBudget({ includedCategoryIds: [cid('my-pets')] })),
      loanStatement(testLoan({ direction: 'borrowed', countedCategoryId: cid('my-pets') })),
      ...savedTitleSeed([testSavedTitle({ categoryId: cid('my-pets') })]),
    );
    const rows = () =>
      Promise.all(
        ['entries', 'budgets', 'loans', 'saved_titles'].map((table) =>
          app.storage.query(`SELECT * FROM ${table} ORDER BY id`),
        ),
      );
    const before = await rows();
    expect(before.map((table) => table.length)).toEqual([1, 1, 1, 1]);

    await app.add(VET_AND_TRAVEL);

    expect(await rows()).toEqual(before);
  });
});

describe('when storage fails (plan §8)', () => {
  it('storage refuses, then recovers: all picked ones, once', async () => {
    app = await openSuggest();

    await app.refused(TRAVEL);
    expect(await app.named('Travel')).toEqual([]);
    expect(app.database.tracker.getState().unsavedCount).toBe(1);
    await app.storageBack();

    await travelOnce();
  });

  it('the answer is lost and sent again: nothing twice, random ids too', async () => {
    app = await openSuggest([MY_PETS]);

    await app.answerLost(VET_AND_TRAVEL);
    await app.storageBack();

    expect(ids(await app.named('Vet'))).toEqual(['random-cat-pets-vet']);
    expect(ids(await app.named('Travel'))).toEqual(['cat-travel']);
    expect(await app.subsOf('cat-travel')).toEqual(['Flights']);
  });

  it('the answer is lost and the person presses again: nothing twice', async () => {
    app = await openSuggest([MY_PETS]);

    await app.answerLost(VET_AND_TRAVEL);
    await app.add({
      ...VET_AND_TRAVEL,
      actionId: 'press-2',
      customSubIds: {
        'cat-pets-vet': cid('second-vet'),
        'cat-travel-flights': cid('second-flights'),
      },
    });
    await app.storageBack();

    expect(ids(await app.named('Vet'))).toEqual(['random-cat-pets-vet']);
    expect(ids(await app.named('Travel'))).toEqual(['cat-travel']);
    expect(ids(await app.named('Flights'))).toEqual(['cat-travel-flights']);
  });

  it('the check after the save fails: "not checked", and the rows are stored', async () => {
    app = await openSuggest();
    app.checkFails();

    await act(() => expect(app.add(TRAVEL)).rejects.toBeInstanceOf(UncheckedSaveError));
    app.readsWork();

    await travelOnce();
  });
});

describe('pressed again (plan §8)', () => {
  it.each([
    ['in the open page', false],
    ['after Back and opening again', true],
  ])('%s: nothing more, and Travel is no longer offered', async (_when, reopen) => {
    app = await openSuggest();
    expect(await app.offered()).toContain('cat-travel');
    await app.add(ALL_TRAVEL);
    const stored = await app.all();
    if (reopen) app.reopen();

    const again = await app.add({ ...ALL_TRAVEL, actionId: 'press-2' });

    expect(again).toEqual({ categoryIds: [], subcategoryIds: [] });
    expect(await app.all()).toEqual(stored);
    expect(await app.subsOf('cat-travel')).toEqual(TRAVEL_SUBS);
    expect(await app.offered()).not.toContain('cat-travel');
  });
});
