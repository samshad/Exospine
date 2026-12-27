/**
 * Pay all due, pressed while the page still shows a Loan in another currency or on another side:
 * no Installment of that Loan is paid, also not the next due one, and the other Loans are.
 */
import {
  type CurrencyCode,
  type EntryId,
  type Loan,
  type LoanId,
  loanPassSteps,
  RESOLUTION_FIELDS,
  utcMillis,
} from '@/domain';
import { act, renderHook } from '@testing-library/react';
import { expect, it } from 'vitest';

import { wrapperFor } from '@/db/testing';

import type { OnHeldBack } from '../hooks/pay-installment';
import { useResolve } from '../hooks/use-resolution-writes';
import { readLoanRows } from '../repositories/loan-rows-read';
import { createLoanStatements, saveLoanStatements } from '../repositories/loan-writes-repository';
import { getLoan } from '../repositories/loans-repository';
import { listWaitingEntries } from '../repositories/schedule-queries';
import { openBinDatabase } from '../testing/bin-fixture';
import { testLoan } from '../testing/loan-fixture';
import { date, INSTALLMENTS, LOAN } from './loan-action-setup';

const TODAY = date('2027-02-20');
const START = date('2026-12-01');
const OTHER = 'loan-2' as LoanId;
const EUR: Partial<Loan> = { currency: 'EUR' as CurrencyCode };

/** Two Loans with two due Installments each (10 Jan and 10 Feb) as the page shows them; then `change`. */
async function payAllAfter(change: Partial<Loan>, auto = false) {
  const database = await openBinDatabase();
  const { client, tracker } = database;
  let n = 0;
  const nextId = () => `r${String((n += 1))}` as EntryId;
  for (const id of [LOAN, OTHER]) {
    const loan = testLoan({ ...INSTALLMENTS, id });
    await tracker.write(
      `entry:seed-${id}`,
      createLoanStatements(loan, START, nextId, utcMillis(1)),
    );
  }
  const all = { scope: { kind: 'all' }, dueBy: TODAY } as const;
  const waiting = await listWaitingEntries(client, { ...all, kinds: null, accountId: null });
  const run = { today: TODAY, originalDay: false, eligible: () => true };
  const steps = loanPassSteps(waiting, { ...run, accounts: [], books: [], categories: [] });
  expect(steps).toHaveLength(2);

  const current = await getLoan(client, LOAN);
  if (current === null) throw new Error('fixture');
  const loan = { ...current.loan, ...change };
  const rows = await readLoanRows(client, LOAN);
  await tracker.write(
    'entry:other-tab',
    saveLoanStatements({ current, loan, startOn: START, rows }, 'edit', nextId, utcMillis(2)),
  );

  const said: Parameters<OnHeldBack>[0][] = [];
  const onHeldBack: OnHeldBack = (why) => said.push(why);
  const { result } = renderHook(() => useResolve(), {
    wrapper: wrapperFor(database),
  });
  const loans = {
    ...all,
    ...run,
    steps,
    ...(auto ? { onlyAsRead: { waiting } } : { onHeldBack }),
  };
  const done = await act(() =>
    result.current.mutateAsync({ plans: [], fields: RESOLUTION_FIELDS, loans }),
  );
  const paid = async (loanId: LoanId) =>
    (
      await client.query<{ currency: string }>(
        `SELECT currency FROM entries
         WHERE loan_id = ? AND kind = 'loan-payment' AND status = 'posted'`,
        [loanId],
      )
    ).map((row) => row.currency);
  return { changed: await paid(LOAN), other: await paid(OTHER), refused: done.loanRefused, said };
}

const TWO = ['CAD', 'CAD'];

it.each<[string, Partial<Loan>]>([
  ['EUR', EUR],
  ['the other side', { direction: 'borrowed' }],
])('the Loan is in %s now: one refusal, and the whole Loan is left out', async (_, change) => {
  expect(await payAllAfter(change)).toEqual({
    changed: [],
    other: TWO,
    refused: 1,
    said: ['not-recorded'],
  });
});

it('its Installments were replaced too: the new ones are not paid in the new currency', async () => {
  expect(await payAllAfter({ ...EUR, installmentCount: 5 })).toEqual({
    changed: [],
    other: TWO,
    refused: 1,
    // The Installment that is gone, then the new one of the changed Loan.
    said: ['not-recorded', 'not-recorded'],
  });
});

it('only its name changed: every due Installment is paid', async () => {
  expect(await payAllAfter({ name: 'Another name' })).toEqual({
    changed: TWO,
    other: TWO,
    refused: 0,
    said: [],
  });
});

it('Auto-pay, where nobody saw the Loan, pays it as it is', async () => {
  expect(await payAllAfter(EUR, true)).toEqual({
    changed: ['EUR', 'EUR'],
    other: TWO,
    refused: 0,
    said: [],
  });
});
