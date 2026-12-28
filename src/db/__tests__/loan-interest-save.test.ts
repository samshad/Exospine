/** Saving, respreading, archiving and restoring a Loan keep its interest, Category and payment. */
import { type CategoryId, type EntryId, type Loan, type MinorUnits, utcMillis } from '@/domain';
import { isRetryingSave } from '@/shared/lib/retrying-save';
import { act, renderHook } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';

import type { DbClient } from '../client/db-client';
import { useSaveLoan } from '../hooks/use-save-loan';
import { respreadLoan } from '../repositories/loan-actions-repository';
import { readLoanRows } from '../repositories/loan-rows-read';
import {
  archiveLoanStatements,
  restoreLoanStatements,
  saveLoanStatements,
} from '../repositories/loan-writes-repository';
import { getLoan } from '../repositories/loans-repository';
import { wrapperFor } from '../testing/query-wrapper';
import { setUp } from './installment-race-setup';
import {
  AT_880,
  BANK,
  envAt,
  interestSeed,
  lastWaiting,
  LOAN,
  openInterestLoan,
} from './loan-action-setup';

const FEES = 'fees' as CategoryId;
let client: DbClient;
afterEach(async () => {
  await client.close();
});

let counter = 0;
const nextId = () => `ls-${String((counter += 1))}` as EntryId;

async function stored() {
  const current = await getLoan(client, LOAN);
  if (current === null) throw new Error('missing loan');
  const rows = await readLoanRows(client, LOAN);
  if (rows.first === null) throw new Error('missing start row');
  return { current, rows, startOn: rows.first.occurredOn };
}

async function save(over: Partial<Loan>) {
  const { current, rows, startOn } = await stored();
  const loan = { ...current.loan, ...over };
  await client.transaction(
    saveLoanStatements({ current, loan, startOn, rows }, 'g2', nextId, utcMillis(2)),
  );
}

/** Each different interest and Category among the waiting Installments, with how many have it. */
const waiting = () =>
  client.query(
    `SELECT amount, loan_interest_amount AS interest, category_id AS category, COUNT(*) AS n
     FROM entries WHERE status = 'scheduled' GROUP BY 1, 2, 3 ORDER BY 1, 2`,
  );

const paymentAmount = async () =>
  (await client.query('SELECT installment_payment_amount AS each FROM loans'))[0];

const lastRow = { amount: 88000, interest: 4663, category: BANK };

describe('the rows of a saved Loan with interest', () => {
  it('a new Loan', async () => {
    client = await openInterestLoan();
    expect(await lastWaiting(client)).toEqual(lastRow);
  });

  it('a new set', async () => {
    client = await openInterestLoan();
    await save({ installmentPaymentAmount: 90000 as MinorUnits });
    expect(await lastWaiting(client)).toEqual({ amount: 90000, interest: 6663, category: BANK });
    expect(await paymentAmount()).toEqual({ each: 90000 });
  });

  it('a new name leaves the set, and only rows with interest get the interest Category', async () => {
    client = await openInterestLoan();
    await client.transaction([
      {
        sql: `UPDATE entries SET loan_interest_amount = NULL, category_id = NULL
          WHERE status = 'scheduled' AND occurred_on = '2027-01-10'`,
        params: [],
      },
    ]);
    await save({ name: 'Renamed', interestCategoryId: FEES });
    expect(
      await client.query(
        `SELECT loan_interest_amount IS NULL AS none, category_id AS category, title, COUNT(*) AS n
         FROM entries WHERE status = 'scheduled' GROUP BY 1, 2, 3 ORDER BY 1`,
      ),
    ).toEqual([
      { none: 0, category: FEES, title: 'Renamed', n: 11 },
      { none: 1, category: null, title: 'Renamed', n: 1 },
    ]);
  });

  it('a Respread', async () => {
    client = await openInterestLoan();
    await client.transaction([
      { sql: "UPDATE entries SET amount = 90000 WHERE status = 'scheduled'", params: [] },
    ]);
    const outcome = await respreadLoan(client, { loanId: LOAN }, envAt(2));
    if (!outcome.ok) throw new Error(outcome.error);
    await client.transaction(outcome.value.statements);
    expect(await lastWaiting(client)).toEqual(lastRow);
  });

  it.each([
    [true, 88000, [{ n: 12 }]],
    [false, null, [{ n: 0 }]],
  ])('archived, then restored with its plan: %s', async (withPlan, each, rows) => {
    client = await openInterestLoan();
    const before = await stored();
    await client.transaction(
      archiveLoanStatements(before.current.loan, before.rows.waiting, 'g2', utcMillis(2)),
    );
    const input = { firstOn: before.current.loan.firstDueDate ?? before.startOn, withPlan };
    await client.transaction(
      restoreLoanStatements(await stored(), input, 'g3', nextId, utcMillis(3)),
    );
    expect(await paymentAmount()).toEqual({ each });
    expect(
      await client.query(
        `SELECT COUNT(*) AS n FROM entries
         WHERE status = 'scheduled' AND loan_interest_amount > 0 AND category_id = 'bank'`,
      ),
    ).toEqual(rows);
  });
});

describe('an answer that was lost', () => {
  it.each([
    ['the interest Category', { interestCategoryId: FEES }, 88000, 4663],
    ['"You pay each time"', { installmentPaymentAmount: 90000 as MinorUnits }, 90000, 6663],
  ])(
    'after a save of only %s: found as stored, written once',
    async (_, over, amount, interest) => {
      const s = await setUp(undefined, AT_880);
      client = s.db;
      await client.transaction(interestSeed());
      const { current, startOn, rows } = await stored();
      const loan = { ...current.loan, ...over };
      const { result } = renderHook(() => useSaveLoan(), { wrapper: wrapperFor(s.database) });

      const real = client.transaction.bind(client);
      vi.spyOn(client, 'transaction').mockImplementationOnce(async (statements) => {
        await real(statements);
        throw new Error('answer lost');
      });
      let error: unknown;
      await act(async () => {
        error = await result.current
          .mutateAsync({ loan, startOn, startRowId: rows.first?.id ?? null })
          .catch((one: unknown) => one);
      });
      if (!isRetryingSave(error)) throw new Error('not kept', { cause: error });
      await act(() => s.database.tracker.flush());

      expect(await error.settled).toBe(true);
      expect(s.database.tracker.getState().unsavedCount).toBe(0);
      expect((await stored()).current.loan).toMatchObject(over);
      const rows12 = (await waiting()) as { amount: number; category: string; n: number }[];
      expect(rows12.reduce((sum, row) => sum + row.n, 0)).toBe(12);
      // The waiting rows keep their Category here: C4 moves them to a new one.
      expect(rows12[0]).toMatchObject({ amount, interest, category: BANK });
    },
  );
});
