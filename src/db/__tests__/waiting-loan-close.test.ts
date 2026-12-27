/** Closing the Account of a waiting loan principal or forgiveness row stops it (#700, ADR 0031). */
import {
  type AccountId,
  closePlanItems,
  type CurrencyCode,
  type MinorUnits,
  planAccountClose,
  utcMillis,
} from '@/domain';
import { act, renderHook } from '@testing-library/react';
import { describe, expect, it } from 'vitest';

import { accountStatement, testAccount, wrapperFor } from '@/db/testing';

import { useUndoCloseAccount } from '../hooks/use-account-writes';

import { closeAccountStatements } from '../repositories/account-close-statements';
import { listAccounts } from '../repositories/accounts-repository';
import { loanEditStatements, readLoanEdit } from '../repositories/loan-save-repository';
import { createEntryStatement } from '../repositories/entries-repository';
import { getLoan } from '../repositories/loans-repository';
import { listWaitingEntries } from '../repositories/schedule-queries';
import { openBinDatabase, writeBin } from '../testing/bin-fixture';
import { loanRow, loanStatement, testLoan } from '../testing/loan-fixture';
import { date, LOAN } from './loan-action-setup';
import { eid } from './schedule-fixtures';

const CHQ = 'chq' as AccountId;
const posted = loanRow('p1', LOAN, 'loan-principal', 100000);
const waiting = (kind: 'loan-principal' | 'loan-forgiveness') =>
  loanRow('w1', LOAN, kind, 20000, {
    status: 'scheduled',
    scheduleKind: 'upcoming',
    occurredOn: date('2026-12-10'),
    dueOn: date('2026-12-10'),
    accountId: CHQ,
  });

async function closeChequing(rows: Parameters<typeof createEntryStatement>[0][]) {
  const database = await openBinDatabase();
  await writeBin(database, [
    accountStatement(testAccount({ id: CHQ, name: 'Chequing', currency: 'CAD' as CurrencyCode })),
    loanStatement(testLoan()),
    ...rows.map((row) => createEntryStatement(row)),
  ]);
  const figures = async () => {
    const loan = await getLoan(database.client, LOAN);
    return `started ${String(loan?.started)}, paid ${String(loan?.paid)}, forgiven ${String(loan?.forgiven)}, left ${String(loan?.remaining)}`;
  };
  const stored = async () => ({
    entries: (
      await database.client.query<{ id: string }>('SELECT id FROM entries ORDER BY id')
    ).map((row) => row.id),
    bin: await database.client.query('SELECT item_type, title FROM recently_deleted'),
  });
  const before = await figures();
  const accounts = await listAccounts(database.client);
  const chequing = accounts.find((account) => account.id === CHQ);
  if (chequing === undefined) throw new Error('missing');
  const found = await listWaitingEntries(database.client, {
    scope: { kind: 'all' },
    dueBy: null,
    kinds: null,
    accountId: CHQ,
  });
  const items = closePlanItems(chequing, found, accounts);
  expect(items.map((item) => [item.targets.length, item.choice.kind])).toEqual([[0, 'stop']]);
  const plan = planAccountClose(items, CHQ);
  await writeBin(database, closeAccountStatements(chequing, null, plan, utcMillis(50_000), 'g'));
  const after = await figures();
  const closed = await stored();
  const undo = async () => {
    const { result } = renderHook(() => useUndoCloseAccount(), { wrapper: wrapperFor(database) });
    await act(() =>
      result.current.mutateAsync({
        accountId: CHQ,
        previousPrimary: null,
        plan,
        groupId: 'g',
        before: { goalItems: [], loanIds: [], books: [], closedAt: utcMillis(50_000) },
      }),
    );
    return { amounts: await figures(), entries: (await stored()).entries };
  };
  return { database, before, after, stored: closed, undo };
}

const AMOUNTS = 'started 100000, paid 0, forgiven 0, left 100000';

describe('closing the Account of a waiting loan row', () => {
  it.each(['loan-forgiveness', 'loan-principal'] as const)(
    'sends a waiting %s row to Recently Deleted and leaves the amounts',
    async (kind) => {
      const result = await closeChequing([posted, waiting(kind)]);
      expect(result.before).toBe(AMOUNTS);
      expect(result.after).toBe(AMOUNTS);
      expect(result.stored.entries).toEqual(['p1']);
      expect(result.stored.bin).toEqual([{ item_type: 'entry', title: 'No category' }]);
      expect(await result.undo()).toEqual({ amounts: AMOUNTS, entries: ['p1', 'w1'] });
    },
  );

  it('stops the only principal row too, with the same amounts, and Undo brings it back', async () => {
    const result = await closeChequing([waiting('loan-principal')]);
    expect([result.before, result.after]).toEqual([AMOUNTS, AMOUNTS]);
    expect(result.stored.entries).toEqual([]);
    expect(await result.undo()).toEqual({ amounts: AMOUNTS, entries: ['w1'] });
  });

  it('leaves a Loan whose only principal row was stopped open to an edit', async () => {
    const { database } = await closeChequing([waiting('loan-principal')]);
    const basis = await readLoanEdit(database.client, LOAN);
    if (basis === null) throw new Error('missing');
    const loan = { ...basis.read.sums.loan, name: 'Renamed', principal: 120000 as MinorUnits };
    await writeBin(
      database,
      loanEditStatements(
        basis,
        { loan, startOn: date('2026-12-01') },
        { groupId: 'e', nextId: () => eid('new'), now: utcMillis(60_000) },
      ),
    );
    expect(await database.client.query('SELECT name, principal FROM loans')).toEqual([
      { name: 'Renamed', principal: 120000 },
    ]);
    expect(await database.client.query('SELECT id FROM entries')).toEqual([]);
    const after = await getLoan(database.client, LOAN);
    expect([after?.started, after?.remaining]).toEqual([120000, 120000]);
  });
});
