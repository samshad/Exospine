/** A level move beside another write that changes what it read from Recently Deleted (#738). */
import { type AccountClosePlan, buildDeleteBundle, type CategoryId, utcMillis } from '@/domain';
import { act, renderHook } from '@testing-library/react';
import { expect, it } from 'vitest';

import { useCloseAccount, useUndoCloseAccount } from '../hooks/use-account-writes';
import { listCategories } from '../repositories/categories-repository';
import { mergeCategoryStatements } from '../repositories/category-merge-statements';
import { createEntryStatement } from '../repositories/entries-repository';
import { deleteBundleStatements } from '../repositories/recently-deleted-repository';
import { binEntry, binned } from '../testing/bin-fixture';
import { categorySeed, testCategory } from '../testing/catalog-fixtures';
import { wrapperFor } from '../testing/query-wrapper';
import { accountMergeBatch as mergeAccountStatements } from './account-merge-batch';
import { BANK, FEES } from './kind-switch-setup';
import { FOOD, HOME, openLevelMove, SAVINGS, VISA } from './level-move-race-setup';

const NOTHING: AccountClosePlan = { moves: [], stops: [] };
const PAIR = { categoryId: FEES.id, subcategoryId: BANK.id };

it('keeps the Entries that a waiting Undo of an Account close puts back into a deleted Goal', async () => {
  const app = await openLevelMove();
  await app.binGoal();
  const { result } = renderHook(() => ({ close: useCloseAccount(), undo: useUndoCloseAccount() }), {
    wrapper: wrapperFor(app.database),
  });
  const { groupId, before } = await act(() =>
    result.current.close.mutateAsync({
      account: VISA,
      primaryId: null,
      plan: NOTHING,
      viewedBookId: null,
    }),
  );
  expect(await app.goalEntries()).toHaveLength(1);
  app.disk.write = () => Promise.reject(new Error('disk full'));
  await act(() =>
    expect(
      result.current.undo.mutateAsync({
        accountId: VISA.id,
        previousPrimary: null,
        plan: NOTHING,
        groupId,
        before,
      }),
    ).rejects.toThrow('Not saved yet'),
  );
  app.disk.write = app.works;

  await app.move(FOOD.id);
  await app.storageBack();

  expect(await app.goalEntries()).toEqual([
    ['on-savings', SAVINGS.id, FOOD.id, BANK.id],
    ['on-visa', VISA.id, FOOD.id, BANK.id],
  ]);
});

it('keeps what an Account merge wrote to a deleted Entry between the read and the write', async () => {
  const app = await openLevelMove();
  await binned(app.database, binEntry('old', { ...PAIR, accountId: VISA.id }));
  app.beforeNextWrite(() => mergeAccountStatements(app.storage, VISA, SAVINGS, utcMillis(9000)));

  await app.move(FOOD.id);

  expect((await app.binItem('entry')).payload).toMatchObject({
    entry: { accountId: SAVINGS.id, categoryId: FOOD.id, subcategoryId: BANK.id },
  });
});

it('gives an Entry deleted between the read and the write the new pair', async () => {
  const row = binEntry('gone', PAIR);
  const app = await openLevelMove(createEntryStatement(row));
  app.beforeNextWrite(() =>
    Promise.resolve(
      deleteBundleStatements(
        buildDeleteBundle(
          [{ type: 'entry', entry: row, categoryName: null }],
          utcMillis(9000),
          'g-gone',
        ),
      ),
    ),
  );

  await app.move(FOOD.id);

  expect((await app.binItem('entry')).payload).toMatchObject({
    entry: { categoryId: FOOD.id, subcategoryId: BANK.id },
  });
});

it('does not write the ids of a merged Category back into a deleted Entry', async () => {
  const rent = testCategory({ id: 'rent' as CategoryId, name: 'Rent', parentId: HOME.id });
  const app = await openLevelMove(...categorySeed([rent]));
  await binned(app.database, binEntry('old', PAIR));
  app.beforeNextWrite(async () => {
    const merge = await mergeCategoryStatements(app.storage, BANK, rent, utcMillis(9000));
    if (!merge.ok) throw new Error(merge.error);
    return merge.value;
  });

  // Whether it is told as "not saved" is for the plan; here only the rows count.
  await app.move(FOOD.id).catch(() => undefined);

  expect((await listCategories(app.storage)).map((row) => row.id)).not.toContain(BANK.id);
  expect((await app.binItem('entry')).payload).toMatchObject({
    entry: { categoryId: HOME.id, subcategoryId: rent.id },
  });
});
