import { type AccountId, type CurrencyCode, type EntryId, HOME_BOOK_ID, utcMillis } from '@/domain';
import { act, renderHook } from '@testing-library/react';
import { describe, expect, it } from 'vitest';

import { useUpdateAccount } from '../hooks/use-account-writes';
import { getAccountUsage } from '../repositories/account-stats-repository';
import { listAccounts, updateAccountStatement } from '../repositories/accounts-repository';
import { createEntryStatement } from '../repositories/entries-repository';
import { accountStatement, testAccount } from '../testing/account-fixture';
import { openBinDatabase, writeBin } from '../testing/bin-fixture';
import { testEntry } from '../testing/entry-fixture';
import { createMemoryClient } from '../testing/memory-client';
import { wrapperFor } from '../testing/query-wrapper';

const ID = 'a1' as AccountId;
const CAD = 'CAD' as CurrencyCode;
const USD = 'USD' as CurrencyCode;

const STORED = testAccount({ id: ID, currency: CAD });
/** Every field the editor shows, changed. */
const CHANGED = testAccount({
  id: ID,
  name: 'Renamed',
  type: 'savings',
  last4: '1234',
  colour: 3,
  defaultBookId: HOME_BOOK_ID,
  currency: USD,
});

const sql = (text: string) => ({ sql: text, params: [] });

const budget = (archived: 0 | 1) =>
  sql(`INSERT INTO budgets (id, name, currency, book_id, kind, side, amount, period_unit,
      start_date, account_ids, is_archived, created_at, updated_at)
    VALUES ('b1', 'Food', 'CAD', 'home', 'overall', 'expense', 5000, 'month', '2026-01-01',
      '["a1"]', ${String(archived)}, 10, 10)`);

const binItem = (type: string, account = 'a1') =>
  sql(`INSERT INTO recently_deleted (id, group_id, item_type, item_id, rows_json, title,
      account_ids, deleted_at, created_at, updated_at)
    VALUES ('r1', 'g', '${type}', 'x', '{}', 'Gone', '["${account}"]', 10, 10, 10)`);

/** One thing of each kind that names the Account, and no other use. */
const USES = {
  Entry: createEntryStatement(
    testEntry({ id: 'e1' as EntryId, accountId: ID, currency: CAD, categoryId: null }),
  ),
  Budget: budget(0),
  'archived Budget': budget(1),
  Loan: sql(`INSERT INTO loans (id, name, direction, principal, currency, book_id, start_mode,
      account_id, plan_kind, created_at, updated_at)
    VALUES ('l1', 'Car', 'borrowed', 5000, 'CAD', 'home', 'record_only', 'a1', 'flexible', 10, 10)`),
  'deleted Entry': binItem('entry'),
  'deleted Transfer': binItem('transfer'),
  'deleted Goal': binItem('goal'),
  'deleted Loan': binItem('loan'),
  'deleted Budget': binItem('budget'),
};

const open = async () => {
  const storage = await createMemoryClient();
  const database = await openBinDatabase(() => Promise.resolve(storage));
  await writeBin(database, [accountStatement(STORED)]);
  return {
    storage,
    database,
    save: () => writeBin(database, [updateAccountStatement(CHANGED, utcMillis(200))]),
    stored: async () => (await listAccounts(storage)).find((account) => account.id === ID),
    /** What the editor counts; above zero it locks the currency. */
    shown: async () => {
      const usage = await getAccountUsage(storage, ID);
      return Object.values(usage).reduce((sum: number, count: number) => sum + count, 0);
    },
  };
};

const { name, type, last4, colour, defaultBookId } = CHANGED;
const OTHER_FIELDS = { name, type, last4, colour, defaultBookId };

describe('the currency of an Account that something uses', () => {
  it.each(Object.entries(USES))(
    'stays while one %s names the Account, and the rest is saved',
    async (_kind, use) => {
      const app = await open();
      await writeBin(app.database, [use]);
      expect(await app.shown()).toBe(1);
      await app.save();
      expect(await app.stored()).toMatchObject({ ...OTHER_FIELDS, currency: CAD });
    },
  );

  it.each([
    ['with nothing that names it', []],
    ['whose id only a deleted item of another Account holds', [binItem('entry', 'a2')]],
  ])('changes for an Account %s', async (_case, others) => {
    const app = await open();
    await writeBin(app.database, others);
    expect(await app.shown()).toBe(0);
    await app.save();
    expect(await app.stored()).toMatchObject({ ...OTHER_FIELDS, currency: USD });
  });

  it('stays when a kept save is written after a Budget took the Account', async () => {
    const app = await open();
    const { result } = renderHook(() => useUpdateAccount(), {
      wrapper: wrapperFor(app.database),
    });
    const works = app.storage.transaction.bind(app.storage);
    app.storage.transaction = () => Promise.reject(new Error('disk full'));
    await expect(act(() => result.current.mutateAsync(CHANGED))).rejects.toThrow('Not saved yet');
    app.storage.transaction = works;
    await app.storage.transaction([budget(0)]);
    await act(() => app.database.tracker.flush());
    expect(await app.stored()).toMatchObject({ ...OTHER_FIELDS, currency: CAD });
  });
});
