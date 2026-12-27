/** Auto-pay beside one row whose next occurrence the check of a write refuses: the others are paid. */
import { type AccountId, DEFAULT_ACCOUNT_ID, type Entry, type LoanId, utcMillis } from '@/domain';
import { act, renderHook } from '@testing-library/react';
import { expect, it } from 'vitest';

import { accountStatement, testAccount, testTransfer, wrapperFor } from '@/db/testing';

import type { SqlValue, Statement } from '../client/db-client';
import { useAutoPayRun } from '../hooks/use-auto-pay-run';
import { createEntryStatement } from '../repositories/entries-repository';
import { createLoanStatements } from '../repositories/loan-writes-repository';
import { setAutoPaySettingStatement } from '../repositories/settings-repository';
import type { Database } from '../startup/start-database';
import { openBinDatabase } from '../testing/bin-fixture';
import { createMemoryClient } from '../testing/memory-client';
import { testLoan } from '../testing/loan-fixture';
import { INSTALLMENTS } from './loan-action-setup';
import { amountOf, bill, day, eid, upcoming } from './schedule-fixtures';

const NOW = utcMillis(50_000);
const GONE = 'gone' as AccountId;
const FAR = 'far' as AccountId;
const CASH = DEFAULT_ACCOUNT_ID;
const GOOD = [bill('g1', '2026-12-05'), bill('g2', '2026-12-06'), bill('g3', '2026-12-07')];

const write = async (database: Database, statements: readonly Statement[]) => {
  const { saved } = await database.tracker.write('entry:seed-rows', statements);
  if (!saved) throw new Error('the seed was not saved');
};

/** Each of `writes` is its own: an old fault is only reached in steps, for one write is refused. */
async function seeded(...writes: readonly (readonly Statement[])[]): Promise<Database> {
  const storage = await createMemoryClient();
  const database = await openBinDatabase(() => Promise.resolve(storage));
  await write(database, [
    ...[GONE, FAR].map((id) => accountStatement(testAccount({ id, name: id }))),
    ...(['repeating', 'upcoming'] as const).map((key) =>
      setAutoPaySettingStatement(key, true, NOW),
    ),
  ]);
  // Unchecked: a Transfer that is not right can only be saved by an older app (#700).
  for (const one of writes) await storage.transaction(one, { unchecked: true });
  await write(database, [{ sql: "DELETE FROM accounts WHERE id = 'gone'" }]);
  await write(database, [
    {
      sql: `INSERT INTO delete_markers (id, table_name, row_id, deleted_at, created_at, updated_at)
        VALUES ('gone', 'accounts', 'gone', 1, 1, 1)`,
    },
  ]);
  return database;
}

const run = async (database: Database, today = day('2026-12-10')) => {
  const { result } = renderHook(() => useAutoPayRun(), { wrapper: wrapperFor(database) });
  return act(() => result.current.mutateAsync({ today }));
};
const inStatus = async (database: Database, status: string) =>
  (
    await database.client.query<{ id: string }>(
      'SELECT id FROM entries WHERE status = ? ORDER BY id',
      [status],
    )
  ).map(({ id }) => id);

const transfer = (from: AccountId, to: AccountId) =>
  testTransfer('t', from, to, bill('t', '2026-12-04', { kind: 'transfer', transferGroup: 't' }));
const [out, into] = transfer(CASH, FAR);
const [outGone, intoGone] = transfer(CASH, GONE);

const BAD: Record<string, readonly (readonly Entry[])[]> = {
  'an Entry on a deleted Account': [[bill('bad', '2026-12-04', { accountId: GONE })]],
  'a Transfer to a deleted Account': [[outGone, intoGone]],
  'a Transfer with two amounts': [[out], [{ ...into, amount: amountOf(999) }]],
  'a Transfer within one Account': [[out], [{ ...into, accountId: CASH }]],
};

it.each(Object.entries(BAD))('leaves %s waiting and pays the three others', async (_name, bad) => {
  const database = await seeded(
    GOOD.map(createEntryStatement),
    ...bad.map((rows) => rows.map(createEntryStatement)),
  );
  expect((await run(database)).paid).toBe(3);
  expect(await inStatus(database, 'posted')).toEqual(['g1', 'g2', 'g3']);
  expect(await inStatus(database, 'scheduled')).toEqual(
    expect.arrayContaining(bad.flat().map(({ id }) => id)),
  );
  // The next day it is still only that one that waits.
  expect((await run(database, day('2026-12-11'))).paid).toBe(0);
});

const allRows = (database: Database) =>
  database.client.query<Record<string, SqlValue>>('SELECT * FROM entries ORDER BY id');

it('pays each period of a good bill once beside several bad rows, also when it runs again', async () => {
  const late = bill('late', '2026-10-05', { amount: amountOf(4321) });
  const bad = [bill('b1', '2026-10-04', { accountId: GONE }), outGone, intoGone];
  const database = await seeded([late, ...bad].map(createEntryStatement));
  const isBad = ({ id }: Record<string, SqlValue>) => bad.some((row) => row.id === id);
  const badBefore = (await allRows(database)).filter(isBad);

  expect((await run(database)).paid).toBe(3);
  const after = await allRows(database);
  expect(after.filter(isBad)).toEqual(badBefore);
  const good = after
    .filter((row) => !isBad(row))
    .map((row) => [row.status, row.due_on, row.occurred_on, row.amount].join(' '));
  expect(good.sort()).toEqual([
    'posted 2026-10-05 2026-10-05 4321',
    'posted 2026-11-05 2026-11-05 4321',
    'posted 2026-12-05 2026-12-05 4321',
    'scheduled 2027-01-05 2027-01-05 4321',
  ]);
  expect((await run(database)).paid).toBe(0);
  expect(await allRows(database)).toEqual(after);
});

it('changes nothing when there are only bad rows', async () => {
  const bad = [bill('b1', '2026-12-04', { accountId: GONE }), outGone, intoGone];
  const database = await seeded(bad.map(createEntryStatement));
  const before = await allRows(database);
  expect((await run(database)).paid).toBe(0);
  expect(await allRows(database)).toEqual(before);
});

it('still pays a right Transfer, a half that is alone and a last one on a deleted Account', async () => {
  const lone = { ...outGone, id: eid('lone'), transferGroup: 'lone', seriesId: 'lone' };
  const once = upcoming('once', '2026-12-04', { accountId: GONE });
  const database = await seeded([out, into, lone, once].map(createEntryStatement));
  expect((await run(database)).paid).toBe(3);
  expect(await inStatus(database, 'posted')).toEqual(['lone', 'once', 't-in', 't-out']);
  expect(await inStatus(database, 'scheduled')).toHaveLength(3);
});

it('pays the Installment of the other Loan when one is on a deleted Account', async () => {
  let n = 0;
  const loan = (id: string) =>
    createLoanStatements(
      testLoan({ ...INSTALLMENTS, id: id as LoanId }),
      day('2026-12-01'),
      () => eid(`s${String((n += 1))}`),
      utcMillis(1),
    );
  const database = await seeded(
    [...loan('a-bad'), ...loan('b-good')],
    [
      {
        sql: `UPDATE entries SET account_id = 'gone'
          WHERE loan_id = 'a-bad' AND status = 'scheduled'`,
      },
    ],
  );
  expect((await run(database, day('2027-01-12'))).paid).toBe(1);
  const paid = await database.client.query(
    "SELECT loan_id FROM entries WHERE kind = 'loan-payment' AND status = 'posted'",
  );
  expect(paid).toEqual([{ loan_id: 'b-good' }]);
});
