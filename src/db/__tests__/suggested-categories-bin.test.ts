// A ready-made Category that was deleted and is picked again in "Suggested categories".
import { act, renderHook } from '@testing-library/react';
import { describe, expect, it } from 'vitest';

import {
  buildDeleteBundle,
  type BudgetId,
  type CategoryId,
  DEFAULT_ACCOUNT_ID,
  type DeleteTarget,
  type EntryId,
  type LoanId,
  type MinorUnits,
  utcMillis,
} from '@/domain';

import { useAddSuggestedCategories } from '../hooks/use-add-suggested-categories';
import { useDeleteCategory } from '../hooks/use-category-writes';
import { useUndoGroup } from '../hooks/use-delete-writes';
import { useRestoreItem } from '../hooks/use-restore-writes';
import { listCategories } from '../repositories/categories-repository';
import {
  deleteBundleStatements,
  listAllBinItems,
} from '../repositories/recently-deleted-repository';
import type { Database } from '../startup/start-database';
import { writeBin } from '../testing/bin-fixture';
import { testBudget } from '../testing/budget-fixture';
import { testEntry } from '../testing/entry-fixture';
import { loanRow, testLoan } from '../testing/loan-fixture';
import { wrapperFor } from '../testing/query-wrapper';
import { openEmpty, PETS, pickOf, VET } from './suggested-categories-bin-setup';

const named = async (database: Database) =>
  (await listCategories(database.client)).map((c) => `${c.id} ${c.name}`).sort();
const binIds = async (database: Database) =>
  (await listAllBinItems(database.client)).map((item) => item.id).sort();
const stored = async (database: Database) => ({
  categories: await database.client.query('SELECT * FROM categories ORDER BY id'),
  bin: await binIds(database),
});

function screen(database: Database) {
  const { result } = renderHook(
    () => ({
      add: useAddSuggestedCategories(),
      del: useDeleteCategory(),
      undo: useUndoGroup(),
      restore: useRestoreItem(),
    }),
    { wrapper: wrapperFor(database) },
  );
  let presses = 0;
  return {
    add: (id: CategoryId) =>
      act(() =>
        result.current.add.mutateAsync({ actionId: `add-${String(++presses)}`, ...pickOf(id) }),
      ),
    press: async (id: CategoryId) => {
      const category = (await listCategories(database.client)).find((c) => c.id === id);
      if (!category) throw new Error(`no category ${id}`);
      return act(() => result.current.del.mutateAsync({ category }));
    },
    undo: (groupId: string) => act(() => result.current.undo.mutateAsync(groupId)),
    restore: (itemId: string) => act(() => result.current.restore.mutateAsync({ itemId })),
  };
}

type Screen = ReturnType<typeof screen>;

async function deleted(person: Screen, id: CategoryId) {
  const result = await person.press(id);
  if (result.kind !== 'deleted') throw new Error(`not deleted: ${id}`);
  return result.groupId;
}

describe.each([
  { what: 'Pets', id: PETS, name: 'Pets', base: [], there: ['cat-pets Pets'] },
  {
    what: 'Vet under Pets',
    id: VET,
    name: 'Vet',
    base: ['cat-pets Pets'],
    there: ['cat-pets Pets', 'cat-pets-vet Vet'],
  },
])('R32, plan §8: $what deleted and picked again', ({ id, name, base, there }) => {
  const refused = { kind: 'refused', check: { kind: 'name-taken', name } };

  async function deletedThenAdded() {
    const database = await openEmpty();
    const person = screen(database);
    if (id === VET) await person.add(PETS);
    await person.add(id);
    const group = await deleted(person, id);
    expect(await named(database)).toEqual(base);
    await person.add(id);
    return { database, person, group, copy: `${group}:${id}` };
  }

  it('is there once again, and the old copy stays in Recently Deleted', async () => {
    const { database, copy } = await deletedThenAdded();

    expect(await named(database)).toEqual(there);
    expect(await binIds(database)).toEqual([copy]);
  });

  it('refuses a Restore of the old copy because the name is taken, and changes nothing', async () => {
    const { database, person, copy } = await deletedThenAdded();
    const before = await stored(database);
    expect(await person.restore(copy)).toMatchObject(refused);
    expect(await stored(database)).toEqual(before);
  });

  it('does not let Undo of the old delete bring the copy back, and changes nothing', async () => {
    const { database, person, group } = await deletedThenAdded();
    const before = await stored(database);
    await expect(person.undo(group)).rejects.toBeDefined();
    expect(await stored(database)).toEqual(before);
  });

  it('can be deleted again, and then only one of the two copies can be restored', async () => {
    const { database, person, copy } = await deletedThenAdded();

    const second = `${await deleted(person, id)}:${id}`;
    expect(await named(database)).toEqual(base);
    expect(await binIds(database)).toEqual([copy, second].sort());

    expect(await person.restore(copy)).toMatchObject({ kind: 'restored' });
    expect(await named(database)).toEqual(there);
    const before = await stored(database);
    expect(await person.restore(second)).toMatchObject(refused);
    expect(await stored(database)).toEqual(before);
  });
});

describe('R32, plan §8: something deleted that names Pets still blocks its delete', () => {
  it.each<{ what: string; target: DeleteTarget }>([
    {
      what: 'a deleted Entry of $12.00',
      target: {
        type: 'entry',
        entry: testEntry({ id: 'e1' as EntryId, amount: 1200 as MinorUnits, categoryId: PETS }),
        categoryName: 'Pets',
      },
    },
    {
      what: 'a deleted Budget',
      target: {
        type: 'budget',
        budget: testBudget({ id: 'b1' as BudgetId }),
        limits: [
          {
            budgetId: 'b1' as BudgetId,
            categoryId: PETS,
            limitAmount: 1200 as MinorUnits,
            limitShare: null,
          },
        ],
        manualEntryIds: [],
        excludedEntryIds: [],
      },
    },
    {
      what: 'a deleted Loan',
      target: {
        type: 'loan',
        loan: testLoan({
          id: 'l1' as LoanId,
          direction: 'borrowed',
          startMode: 'account',
          accountId: DEFAULT_ACCOUNT_ID,
          interestCategoryId: PETS,
        }),
        entries: [
          loanRow('l1-start', 'l1' as LoanId, 'loan-principal', 100000, { direction: 'inflow' }),
        ],
      },
    },
  ])('keeps Pets, added again, because of $what', async ({ target }) => {
    const database = await openEmpty();
    const person = screen(database);
    await person.add(PETS);
    await deleted(person, PETS);
    await person.add(PETS);
    await writeBin(
      database,
      deleteBundleStatements(buildDeleteBundle([target], utcMillis(9000), 'used')),
    );

    expect(await person.press(PETS)).toMatchObject({
      kind: 'refused',
      refusal: 'in-use',
      usage: { deletedItems: 1 },
    });
    expect(await named(database)).toEqual(['cat-pets Pets']);
  });
});
