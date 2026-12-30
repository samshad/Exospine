import { type CategoryId, type EntryId, type LoanId, utcMillis } from '@/domain';
import { act, renderHook } from '@testing-library/react';
import { describe, expect, it } from 'vitest';

import type { DbClient, Statement } from '../client/db-client';
import { usePayLoan } from '../hooks/use-loan-actions';
import { createLoanStatements } from '../repositories/loan-writes-repository';
import { startDatabase } from '../startup/start-database';
import { fixedOwnership } from '../testing/fake-tabs';
import { testLoan } from '../testing/loan-fixture';
import { createMemoryClient } from '../testing/memory-client';
import { createMemoryStorage } from '../testing/memory-storage';
import { wrapperFor } from '../testing/query-wrapper';
import { openFakeDrive } from '../testing/fake-drive';
import { createFakeLoginPort } from '../testing/fake-login-port';
import { date } from './loan-action-setup';

const LOAN = 'loan-1' as LoanId;
const TODAY = date('2026-12-19');
/** A Flexible Lent Loan of 1000.00 whose payments count under Category "old". */
const LENT = testLoan({ countedCategoryId: 'old' as CategoryId });

describe('Loan action save keys', () => {
  it('keeps both of two payments made while the first is still waiting to save', async () => {
    let failing = false;
    const db: DbClient = await createMemoryClient();
    // The storage refuses every write while `failing` is on, so a saved change waits in the tracker.
    const flaky: DbClient = {
      query: (sql, params) => db.query(sql, params),
      transaction: (statements: readonly Statement[]) =>
        failing ? Promise.reject(new Error('disk busy')) : db.transaction(statements),
      close: () => db.close(),
    };
    const started = await startDatabase({
      checkSupport: () => Promise.resolve({ ok: true, value: true }),
      ownership: fixedOwnership(),
      openClient: () => Promise.resolve(flaky),
      requestPersistence: () => Promise.resolve(),
      storage: createMemoryStorage(),
      login: createFakeLoginPort(),
      drive: openFakeDrive,
    });
    if (started.kind !== 'ready') throw new Error('database did not start');
    let n = 0;
    const nextId = () => `s${String((n += 1))}` as EntryId;
    await db.transaction(createLoanStatements(LENT, date('2026-12-01'), nextId, utcMillis(1)));
    const { result } = renderHook(() => usePayLoan(), { wrapper: wrapperFor(started.database) });
    const pay = (amount: number) =>
      result.current.mutateAsync({
        loanId: LOAN,
        seen: null,
        amount,
        date: TODAY,
        today: TODAY,
        accountId: null,
        paying: null,
      });

    failing = true;
    await act(async () => {
      await expect(pay(10000)).rejects.toThrow();
      await expect(pay(5000)).rejects.toThrow();
    });
    failing = false;
    await act(() => started.database.tracker.flush());

    const payments = await db.query<{ amount: number }>(
      `SELECT amount FROM entries WHERE loan_id = ? AND kind = 'loan-payment' ORDER BY amount`,
      [LOAN],
    );
    expect(payments.map((row) => row.amount)).toEqual([5000, 10000]);
    started.database.tracker.stop();
  });
});
