import { type EntryId, type LoanId, type MinorUnits, utcMillis } from '@/domain';
import { QueryClient } from '@tanstack/react-query';
import { renderHook, waitFor } from '@testing-library/react';
import { describe, expect, it } from 'vitest';

import { useLoanEditorRows } from '../hooks/use-loans';
import { createLoanStatements } from '../repositories/loan-writes-repository';
import { startDatabase } from '../startup/start-database';
import { fixedOwnership } from '../testing/fake-tabs';
import type { DbClient } from '../client/db-client';
import { testLoan } from '../testing/loan-fixture';
import { createMemoryClient } from '../testing/memory-client';
import { createMemoryStorage } from '../testing/memory-storage';
import { wrapperFor } from '../testing/query-wrapper';
import { openFakeDrive } from '../testing/fake-drive';
import { createFakeLoginPort } from '../testing/fake-login-port';
import { date, LOAN } from './loan-action-setup';

async function open() {
  const held: { writer?: DbClient } = {};
  const started = await startDatabase({
    checkSupport: () => Promise.resolve({ ok: true, value: true }),
    ownership: fixedOwnership(),
    openClient: async () => {
      const client = await createMemoryClient();
      held.writer = client;
      return client;
    },
    requestPersistence: () => Promise.resolve(),
    storage: createMemoryStorage(),
    login: createFakeLoginPort(),
    drive: openFakeDrive,
  });
  if (started.kind !== 'ready' || held.writer === undefined)
    throw new Error('database did not start');
  return { database: started.database, writer: held.writer };
}

const startOf = (database: Awaited<ReturnType<typeof open>>['database'], id: LoanId | null) =>
  renderHook(() => useLoanEditorRows(id), {
    wrapper: wrapperFor(
      database,
      new QueryClient({ defaultOptions: { queries: { retry: false } } }),
    ),
  });

describe('Loan editor rows hook', () => {
  it('reads the first Principal row, whatever later rows are dated (story 61)', async () => {
    const { database, writer } = await open();
    let n = 0;
    await writer.transaction(
      createLoanStatements(
        testLoan(),
        date('2026-12-01'),
        () => `s${String((n += 1))}` as EntryId,
        utcMillis(1),
      ),
    );
    const { result } = startOf(database, LOAN);
    await waitFor(() => {
      expect(result.current.data?.startOn).toBe('2026-12-01');
    });
  });

  it('picks one row when two Principal rows share the first date (earliest created, then id)', async () => {
    const { database, writer } = await open();
    await writer.transaction(
      createLoanStatements(testLoan(), date('2026-12-01'), () => 'p-b' as EntryId, utcMillis(5)),
    );
    // A second Principal row on the same date, created earlier, dated the same: it must win.
    const [row] = await writer.query<Record<string, string | number | null>>(
      `SELECT * FROM entries WHERE id = 'p-b'`,
    );
    if (row === undefined) throw new Error('no principal row');
    const copy = { ...row, id: 'p-a', created_at: 1, occurred_on: '2026-12-01' };
    const columns = Object.keys(copy);
    await writer.transaction([
      {
        sql: `INSERT INTO entries (${columns.join(', ')}) VALUES (${columns.map(() => '?').join(', ')})`,
        params: Object.values(copy),
      },
    ]);
    const { result } = startOf(database, LOAN);
    await waitFor(() => {
      expect(result.current.data?.startOn).toBe('2026-12-01');
    });
  });

  it('keeps the first date when a later Principal row (lend or borrow more) exists', async () => {
    const { database, writer } = await open();
    await writer.transaction(
      createLoanStatements(testLoan(), date('2026-12-01'), () => 'p-a' as EntryId, utcMillis(1)),
    );
    const [row] = await writer.query<Record<string, string | number | null>>(
      `SELECT * FROM entries WHERE id = 'p-a'`,
    );
    if (row === undefined) throw new Error('no principal row');
    // Created before the first row and with a lower id, but dated later: the date decides.
    const more = { ...row, id: 'p-0', created_at: 0, occurred_on: '2027-01-15' };
    const columns = Object.keys(more);
    await writer.transaction([
      {
        sql: `INSERT INTO entries (${columns.join(', ')}) VALUES (${columns.map(() => '?').join(', ')})`,
        params: Object.values(more),
      },
    ]);
    const { result } = startOf(database, LOAN);
    await waitFor(() => {
      expect(result.current.data?.startOn).toBe('2026-12-01');
    });
  });

  it('reads the waiting Installments by due date, not the first Principal row', async () => {
    const { database, writer } = await open();
    let n = 0;
    await writer.transaction(
      createLoanStatements(
        testLoan({
          planKind: 'installments',
          installmentCount: 3,
          intervalCount: 1,
          intervalUnit: 'monthly',
          firstDueDate: date('2027-01-10'),
          monthlyPayment: 33333 as MinorUnits,
        }),
        date('2026-12-01'),
        () => `s${String((n += 1))}` as EntryId,
        utcMillis(1),
      ),
    );
    // February's Installment is gone (paid out of order), so January's and March's wait.
    await writer.transaction([
      {
        sql: `DELETE FROM entries WHERE status = 'scheduled' AND occurred_on = '2027-02-10'`,
        params: [],
      },
    ]);
    const { result } = startOf(database, LOAN);
    await waitFor(() => {
      expect(result.current.data?.waiting.map((row) => row.dueOn)).toEqual([
        '2027-01-10',
        '2027-03-10',
      ]);
    });
  });

  it('stays off for a bad address', () => {
    return open().then(({ database }) => {
      const { result } = startOf(database, null);
      expect(result.current.fetchStatus).toBe('idle');
    });
  });
});
