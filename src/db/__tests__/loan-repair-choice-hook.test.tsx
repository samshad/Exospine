/** The read of the choice on the page of a doubled Loan: what it gives, and when it reads again. */
import type { LoanId } from '@/domain';
import { act, renderHook, waitFor } from '@testing-library/react';
import { expect, it } from 'vitest';

import { usePayLoan } from '../hooks/use-loan-actions';
import { useSaveLoan } from '../hooks/use-save-loan';
import { useLoanRepairChoice, useRepairLoan, useUndoLoanRepair } from '../loans';
import { readWaitingEntries } from '../repositories/loan-actions-repository';
import { readLoanRepair } from '../repositories/loan-repair-repository';
import { wrapperFor } from '../testing/query-wrapper';
import { date, TODAY } from './loan-action-setup';
import { CASES, DOUBLED, start } from './loan-repair-hook-setup';

const ROWS = CASES[0]?.[1] ?? [];

async function open() {
  const s = await start(ROWS);
  const { result } = renderHook(
    () => ({
      choice: useLoanRepairChoice(DOUBLED),
      off: useLoanRepairChoice(null),
      other: useLoanRepairChoice('gone' as LoanId),
      repair: useRepairLoan(),
      undo: useUndoLoanRepair(),
      pay: usePayLoan(),
      save: useSaveLoan(),
    }),
    { wrapper: wrapperFor(s.database) },
  );
  await waitFor(() => {
    expect(result.current.choice.data?.options[0]).toBeDefined();
  });
  return { ...s, result };
}

it('gives the choice as stored, null when there is none, and is off without a Loan', async () => {
  const { result, seen } = await open();
  expect(result.current.choice.data?.options[0]).toEqual(await seen());
  await waitFor(() => {
    expect(result.current.other.isSuccess).toBe(true);
  });
  expect(result.current.other.data).toBeNull();
  expect(result.current.off.fetchStatus).toBe('idle');
});

it('says loading, then failed, and never "none" for either', async () => {
  const s = await start(ROWS);
  s.db.query = () => Promise.reject(new Error('no read'));
  const { result } = renderHook(() => useLoanRepairChoice(DOUBLED), {
    wrapper: wrapperFor(s.database),
  });
  expect([result.current.isPending, result.current.data]).toEqual([true, undefined]);
  await waitFor(() => {
    expect(result.current.isError).toBe(true);
  });
  expect(result.current.data).toBeUndefined();
});

it('reads again after the press, and after its Undo', async () => {
  const { result, seen } = await open();
  const option = await seen();
  const done = await act(() =>
    result.current.repair.mutateAsync({ loanId: DOUBLED, seen: option }),
  );
  if (done.kind !== 'written') throw new Error(done.kind);
  await waitFor(() => {
    expect(result.current.choice.data).toBeNull();
  });
  await act(() => result.current.undo.mutateAsync(done.undo));
  await waitFor(() => {
    expect(result.current.choice.data?.options[0]?.goes.rows).toHaveLength(4);
  });
});

it('reads again after a payment', async () => {
  const { result, db } = await open();
  const before = result.current.choice.data;
  const pay = { loanId: DOUBLED, seen: null, amount: 5000, date: TODAY, today: TODAY };
  // The dialog names the soonest Installment, one of January's twins.
  const [soonest] = await readWaitingEntries(db, DOUBLED);
  await act(() =>
    result.current.pay.mutateAsync({ ...pay, accountId: null, paying: soonest?.id ?? null }),
  );
  await waitFor(() => {
    expect(result.current.choice.data).not.toEqual(before);
  });
  // The two sets no longer match, so no way out is offered.
  expect(result.current.choice.data).toEqual((await readLoanRepair(db, DOUBLED))?.choice);
  expect(result.current.choice.data?.kind).toBe('none');
});

it('reads again after an edit of the Loan', async () => {
  const { result, here } = await open();
  const before = result.current.choice.data;
  await waitFor(() => {
    expect(here.shown().loan).toBeDefined();
  });
  const stored = here.shown().loan;
  if (stored === undefined) throw new Error('no Loan');
  const loan = { ...stored, installmentCount: 5 };
  await act(() => result.current.save.mutateAsync({ loan, startOn: date('2026-02-01') }));
  await waitFor(() => {
    expect(result.current.choice.data).not.toEqual(before);
  });
});
