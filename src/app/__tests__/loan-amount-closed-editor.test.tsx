/** #707 B and C: Edit loan on an Account Loan whose Account is closed. */
import { describe, expect, it, vi } from 'vitest';

import {
  balanceOf,
  CLOSED_TEXT,
  editableAmounts,
  FIRST_ENTRY_ACCOUNT_CLOSED,
  LOAN_ACCOUNT_CLOSED,
  openClosedLoan,
  setDecemberClock,
} from './helpers/loan-amount-closed-setup';
import { AMOUNT, FOUR, holding, openAccountLoan, stored } from './helpers/loan-amount-save-setup';
import { SAVED } from './helpers/loan-edit-app';

vi.mock('@/shared/lib/device-clock', async () =>
  (await import('@/test/mock-device-clock')).deviceClockMock(),
);
setDecemberClock();

const WAITING = [1250000, 1250000, 1250000, 1250000];
const PLANS = [
  ['a Flexible Loan', {}, LOAN_ACCOUNT_CLOSED, [], 'acc-bank'],
  ['an Installments Loan', FOUR, LOAN_ACCOUNT_CLOSED, WAITING, 'acc-bank'],
  [
    'a Loan whose first Entry alone is on a Closed Account',
    {},
    FIRST_ENTRY_ACCOUNT_CLOSED,
    [],
    'acc-old',
  ],
] as const;

function expectLocked(app: Awaited<ReturnType<typeof openClosedLoan>>) {
  expect(editableAmounts(app)).toEqual([]);
  expect(app.editor().getByText(/50,?000\.00/)).toBeVisible();
  expect(app.editor().getByText(CLOSED_TEXT)).toBeVisible();
}

describe.each(PLANS)('Edit loan on %s', (_, plan, more, waiting, closed) => {
  it('shows the amount as text, with the reason', async () => {
    const app = await openClosedLoan(plan, [...more]);
    expectLocked(app);
  });

  it('formats that amount as money is read, with its thousands mark', async () => {
    const app = await openClosedLoan(plan, [...more]);
    expect(app.editor().getByText(/50,000\.00/)).toBeVisible();
  });

  it('saves a new name and leaves the money as it was', async () => {
    const app = await openClosedLoan(plan, [...more]);
    expect(await balanceOf(app, closed)).toBe(5000000);
    await app.type('Loan name', 'Van loan');
    await app.save();
    await app.closed();
    expect(app.said()).toEqual([SAVED]);
    expect(await app.loan()).toMatchObject({ name: 'Van loan', principal: 5000000 });
    expect(await stored(app)).toEqual(holding(5000000, [...waiting]));
    // Soft: the reopened editor is checked even when the balance moved.
    expect.soft(await balanceOf(app, closed)).toBe(5000000);
    await app.reopen('Van loan');
    expectLocked(app);
  });
});

describe('Edit loan while the Account is open', () => {
  it('has an editable "Loan amount" and no reason', async () => {
    const app = await openAccountLoan();
    expect(app.editor().getByRole('textbox', { name: AMOUNT })).toBeEnabled();
    expect(editableAmounts(app).length).toBeGreaterThan(0);
    expect(app.editor().queryByText(CLOSED_TEXT)).toBeNull();
  });
});
