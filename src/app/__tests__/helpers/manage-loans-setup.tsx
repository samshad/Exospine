import { entrySeed, loanStatement, testLoan } from '@/db/testing';
import type { Statement } from '@/db';
import type { Loan, LoanId } from '@/domain';
import { screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { vi } from 'vitest';

import { controlledStart } from './controlled-start';
import { loanRow } from './loan-seed';
import { ONBOARDED, renderApp } from './render-app';

const lid = (id: string) => id as LoanId;
export const CAR = testLoan({
  id: lid('l-car'),
  name: 'Car loan',
  direction: 'borrowed',
  isPinned: false,
  sortOrder: 1,
});
export const SAM = testLoan({
  id: lid('l-sam'),
  name: 'Loan to Sam',
  direction: 'lent',
  isPinned: false,
  sortOrder: 2,
});
export const DONE = testLoan({
  id: lid('l-done'),
  name: 'Paid back',
  direction: 'lent',
  isPinned: false,
  sortOrder: 3,
});
export const OLD = testLoan({
  id: lid('l-old'),
  name: 'Old loan',
  direction: 'borrowed',
  isArchived: true,
  sortOrder: 4,
});

/** A Principal row for each Loan, and a full payment on DONE so it is settled. */
export const ROWS = entrySeed([
  loanRow('p-car', CAR.id, 'loan-principal', 500000),
  loanRow('p-sam', SAM.id, 'loan-principal', 100000),
  loanRow('p-done', DONE.id, 'loan-principal', 20000),
  loanRow('pay-done', DONE.id, 'loan-payment', 20000),
  loanRow('p-old', OLD.id, 'loan-principal', 30000),
]);

/** Opens Manage loans (or `path`) over the given Loans; the write client is controllable. */
export function openManage(
  loans: readonly Loan[] = [CAR, SAM, DONE, OLD],
  extra: readonly Statement[] = ROWS,
  path = '/plan/loans/manage',
  from?: string,
) {
  const c = controlledStart([...ONBOARDED, ...loans.map(loanStatement), ...extra]);
  const view = renderApp({ path, ...(from === undefined ? {} : { from }), start: c.start });
  return { ...view, c, user: userEvent.setup({ advanceTimers: vi.advanceTimersByTime }) };
}

/** The `<li>` row of the Loan named `name` (its name link). */
export function rowOf(name: string): HTMLElement {
  const row = screen.getByRole('link', { name: new RegExp(`^${name}$`) }).closest('li');
  if (row === null) throw new Error(`no row for ${name}`);
  return row;
}

export const openArchived = async (user: ReturnType<typeof userEvent.setup>) => {
  await user.click(await screen.findByRole('button', { name: 'Archived loans' }));
};
