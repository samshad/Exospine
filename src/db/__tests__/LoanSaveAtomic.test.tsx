import { type EntryId, type Loan, type LoanId, utcMillis } from '@/domain';
import { act, renderHook } from '@testing-library/react';
import { describe, expect, it } from 'vitest';

import type { DbClient } from '../client/db-client';
import { useSaveEntry } from '../hooks/use-entries';
import { LoanWriteRefused } from '../repositories/loan-write-request';
import { createLoanStatements } from '../repositories/loan-writes-repository';
import { type Database, startDatabase } from '../startup/start-database';
import { testEntry } from '../testing/entry-fixture';
import { fixedOwnership } from '../testing/fake-tabs';
import { testLoan } from '../testing/loan-fixture';
import { createMemoryClient } from '../testing/memory-client';
import { createMemoryStorage } from '../testing/memory-storage';
import { wrapperFor } from '../testing/query-wrapper';
import { openFakeDrive } from '../testing/fake-drive';
import { createFakeLoginPort } from '../testing/fake-login-port';
import { date, INSTALLMENTS, LOAN, TODAY } from './loan-action-setup';

let writer: DbClient | null = null;

async function openWithLoan(overrides: Partial<Loan> = INSTALLMENTS): Promise<Database> {
  let n = 0;
  const result = await startDatabase({
    checkSupport: () => Promise.resolve({ ok: true, value: true }),
    ownership: fixedOwnership(),
    openClient: async () => {
      writer = await createMemoryClient();
      return writer;
    },
    requestPersistence: () => Promise.resolve(),
    storage: createMemoryStorage(),
    login: createFakeLoginPort(),
    drive: openFakeDrive,
  });
  if (result.kind !== 'ready') throw new Error('database did not start');
  await writer?.transaction(
    createLoanStatements(
      testLoan(overrides),
      date('2026-12-01'),
      () => `s${String((n += 1))}` as EntryId,
      utcMillis(1),
    ),
  );
  return result.database;
}

const waiting = async (database: Database) =>
  (
    await database.client.query<{ amount: number }>(
      `SELECT amount FROM entries WHERE loan_id = 'loan-1' AND status = 'scheduled' ORDER BY occurred_on`,
    )
  ).map((row) => row.amount);

const entryRows = (database: Database) =>
  database.client.query<{ id: string }>(`SELECT id FROM entries WHERE id = 'pay-1'`);

const payment = (amount: number) =>
  testEntry({
    id: 'pay-1' as EntryId,
    kind: 'loan-payment',
    direction: 'inflow',
    amount: amount as never,
    occurredOn: TODAY,
    loanId: LOAN,
  });

function pay(loanId: LoanId, amount: number) {
  return {
    type: 'loan-pay',
    loanId,
    amount,
    date: TODAY,
    today: TODAY,
    accountId: null,
  } as const;
}

describe('Save with Loan write requests', () => {
  it('writes the Entry and the Loan changes in one save (stories 95, 99)', async () => {
    const database = await openWithLoan();
    const { result } = renderHook(() => useSaveEntry(), { wrapper: wrapperFor(database) });
    await act(() =>
      result.current.mutateAsync({
        entry: payment(30000),
        isNew: true,
        next: [],
        learned: null,
        writes: [pay(LOAN, 30000)],
      }),
    );
    expect(await entryRows(database)).toHaveLength(1);
    expect(await waiting(database)).toEqual([25000, 25000, 20000]);
  });

  it('a refused write request leaves nothing changed', async () => {
    const database = await openWithLoan();
    const { result } = renderHook(() => useSaveEntry(), { wrapper: wrapperFor(database) });
    await expect(
      act(() =>
        result.current.mutateAsync({
          entry: payment(30000),
          isNew: true,
          next: [],
          learned: null,
          writes: [pay(LOAN, 30000), pay('no-such-loan' as LoanId, 100)],
        }),
      ),
    ).rejects.toBeInstanceOf(LoanWriteRefused);
    expect(await entryRows(database)).toEqual([]);
    expect(await waiting(database)).toEqual([25000, 25000, 25000, 25000]);
  });

  it('a payment above what is left is refused and saves nothing', async () => {
    const database = await openWithLoan();
    const { result } = renderHook(() => useSaveEntry(), { wrapper: wrapperFor(database) });
    await expect(
      act(() =>
        result.current.mutateAsync({
          entry: payment(200000),
          isNew: true,
          next: [],
          learned: null,
          writes: [pay(LOAN, 200000)],
        }),
      ),
    ).rejects.toMatchObject({ reason: 'above-remaining' });
    expect(await entryRows(database)).toEqual([]);
  });

  it('a statement that fails in the batch rolls the whole save back', async () => {
    const database = await openWithLoan();
    const { result } = renderHook(() => useSaveEntry(), { wrapper: wrapperFor(database) });
    // Storage refuses the next occurrence: the batch fails after the Loan changes.
    await expect(
      act(() =>
        result.current.mutateAsync({
          entry: payment(30000),
          isNew: true,
          next: [{ ...payment(30000), id: 'next' as never, title: null as never }],
          learned: null,
          writes: [pay(LOAN, 30000)],
        }),
      ),
    ).rejects.toBeDefined();
    expect(await entryRows(database)).toEqual([]);
    expect(await waiting(database)).toEqual([25000, 25000, 25000, 25000]);
  });
});
