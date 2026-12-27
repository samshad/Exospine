/** Respread of a Loan whose Installments are all gone counts the payments made (#663, L104). */
import { type CivilDate, editedInstallments } from '@/domain';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';

import { getLoan } from '../repositories/loans-repository';
import { LOAN } from './loan-action-setup';
import { ON_ACCOUNT, respread, waitingRows } from './undo-close-setup';
import { lent, openLoanApp, paid } from './undo-loan-setup';

beforeEach(() => {
  vi.useFakeTimers({ toFake: ['Date'], now: Date.parse('2026-03-19T12:00:00Z') });
});
afterEach(() => {
  vi.useRealTimers();
});

const PLAN = { ...ON_ACCOUNT, installmentCount: 12, firstDueDate: '2026-01-05' as CivilDate };
const payments = ['2026-01-05', '2026-02-05', '2026-03-05'].map((on, i) =>
  paid(`paid-${String(i)}`, 10000, { occurredOn: on as CivilDate }),
);

it('writes the 9 still to pay from April 5, the rows the edit form then shows', async () => {
  const app = await openLoanApp([lent('more', 20000), ...payments], PLAN);
  expect(await waitingRows(app)).toEqual([]);
  const stored = await getLoan(app.storage, LOAN);
  if (stored === null) throw new Error('fixture');
  expect(editedInstallments(stored, stored.loan, [])).toBeNull();

  await respread(app);
  const handed = (await waitingRows(app)).map(({ id, dueOn, amount }) => ({
    id,
    dueOn: (dueOn ?? '') as CivilDate,
    amount,
    interest: null,
  }));
  const shown = editedInstallments(stored, stored.loan, handed);
  const rows = (await waitingRows(app)).map((row) => ({
    dueOn: row.dueOn,
    amount: row.amount,
    interest: null,
  }));
  expect(rows).toHaveLength(9);
  expect(rows[0]).toEqual({ dueOn: '2026-04-05', amount: 10000, interest: null });
  expect(rows.at(-1)).toEqual({ dueOn: '2026-12-05', amount: 10000, interest: null });
  expect(rows).toEqual(shown);
});

it('writes one on the next date when the count is used up and something is left', async () => {
  const app = await openLoanApp(payments, { ...PLAN, installmentCount: 3 });
  await respread(app);
  const rows = (await waitingRows(app)).map(({ dueOn, amount }) => ({ dueOn, amount }));
  expect(rows).toEqual([{ dueOn: '2026-04-05', amount: 70000 }]);
});
