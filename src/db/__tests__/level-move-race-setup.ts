import {
  type AccountId,
  type CategoryId,
  type EntryId,
  planLevelMove,
  type RecentlyDeletedItem,
  utcMillis,
} from '@/domain';
import { act } from '@testing-library/react';

import type { Statement } from '../client/db-client';
import { listCategories } from '../repositories/categories-repository';
import { createEntryStatement } from '../repositories/entries-repository';
import { planDeleteGoal } from '../repositories/goal-delete-repository';
import { listAllBinItems } from '../repositories/recently-deleted-repository';
import { accountStatement, testAccount } from '../testing/account-fixture';
import { writeBin } from '../testing/bin-fixture';
import { categorySeed, testCategory } from '../testing/catalog-fixtures';
import { testEntry } from '../testing/entry-fixture';
import { goalStatement, testGoal } from '../testing/goal-fixture';
import { BANK, FEES, openKindSwitch } from './kind-switch-setup';

export const FOOD = testCategory({ id: 'food' as CategoryId, name: 'Food', kind: 'expense' });
export const HOME = testCategory({ id: 'home' as CategoryId, name: 'Home', kind: 'expense' });
export const VISA = testAccount({ id: 'visa' as AccountId, name: 'Visa', isDefault: false });
export const SAVINGS = testAccount({ id: 'savings' as AccountId, name: 'Savings' });

const goal = testGoal();
const planned = (id: string, accountId: AccountId) =>
  testEntry({
    id: id as EntryId,
    accountId,
    goalId: goal.id,
    status: 'scheduled',
    categoryId: FEES.id,
    subcategoryId: BANK.id,
  });

/** "Bank" stands under "Fees"; "Food" and "Home" are free main Categories of the same Kind. */
export async function openLevelMove(...seed: readonly Statement[]) {
  const app = await openKindSwitch(
    ...categorySeed([FOOD, HOME]),
    accountStatement(VISA),
    accountStatement(SAVINGS),
    ...seed,
  );
  const { storage, disk, works } = app;
  /** Presses the move of "Bank" under `parentId`, planned from what the screen shows now. */
  const move = async (parentId: CategoryId | null, categoryId = BANK.id) => {
    const plan = planLevelMove({ categoryId, parentId }, await listCategories(storage));
    if (!plan.ok) throw new Error(plan.error);
    const { category } = plan.value;
    return act(() => app.save(category, { move: plan.value }));
  };
  /** Another write lands after the next batch was planned and before it is written. */
  const beforeNextWrite = (between: () => Promise<readonly Statement[]>) => {
    disk.write = async (...write) => {
      disk.write = works;
      await works(await between());
      await works(...write);
    };
  };
  /** A deleted Goal with one planned Entry on Visa and one on Savings, both on "Bank". */
  const binGoal = async () => {
    await writeBin(app.database, [
      goalStatement(goal),
      createEntryStatement(planned('on-visa', VISA.id)),
      createEntryStatement(planned('on-savings', SAVINGS.id)),
    ]);
    const deleted = await planDeleteGoal(storage, goal.id, utcMillis(5000), 'g1');
    if (deleted === null) throw new Error('no Goal');
    await writeBin(app.database, deleted);
  };
  const binItem = async (type: RecentlyDeletedItem['itemType']) => {
    const item = (await listAllBinItems(storage)).find((one) => one.itemType === type);
    if (item === undefined) throw new Error(`no ${type} item`);
    return item;
  };
  const goalEntries = async () => {
    const { payload } = await binItem('goal');
    if (payload.type !== 'goal') throw new Error('not a Goal');
    return payload.entries
      .map((row) => [row.id, row.accountId, row.categoryId, row.subcategoryId])
      .sort();
  };
  const place = async (id: CategoryId = BANK.id) =>
    (await storage.query('SELECT parent_id, kind FROM categories WHERE id = ?', [id]))[0];
  /** Every row a level move can touch, stamps included. */
  const rows = () =>
    Promise.all(
      [
        'categories',
        'entries',
        'saved_titles',
        'saved_reports',
        'recently_deleted',
        'device_preferences',
        'loans',
      ].map((table) => storage.query(`SELECT * FROM ${table} ORDER BY 1`)),
    );
  /** A Subcategory under nothing or under a Subcategory, or of another Kind than its main one. */
  const brokenTree = () =>
    storage.query(
      `SELECT c.id FROM categories c LEFT JOIN categories p ON p.id = c.parent_id
       WHERE c.parent_id IS NOT NULL
         AND (p.id IS NULL OR p.parent_id IS NOT NULL OR p.kind <> c.kind)`,
    );
  /** Entries and Saved Titles whose pair is not one that the Categories have. */
  const brokenPairs = () =>
    storage.query(
      ['entries', 'saved_titles']
        .map(
          (table) => `SELECT r.id FROM ${table} r
            LEFT JOIN categories m ON m.id = r.category_id
            LEFT JOIN categories s ON s.id = r.subcategory_id
            WHERE (r.category_id IS NOT NULL AND (m.id IS NULL OR m.parent_id IS NOT NULL))
              OR (r.subcategory_id IS NOT NULL
                AND (s.id IS NULL OR s.parent_id IS NOT r.category_id))`,
        )
        .join(' UNION ALL '),
    );
  return {
    ...app,
    move,
    beforeNextWrite,
    binGoal,
    binItem,
    goalEntries,
    place,
    rows,
    brokenTree,
    brokenPairs,
  };
}
