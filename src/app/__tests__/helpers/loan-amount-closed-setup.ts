/** #707: the Account Loan `l1` of 50,000.00 and the ways its amount gets locked. */
import type { Statement } from '@/db';
import { accountStatement, testAccount } from '@/db/testing';
import type { AccountId, Loan } from '@/domain';
import { afterEach, beforeEach, vi } from 'vitest';

import { openAccountLoan } from './loan-amount-save-setup';

export const CLOSED_TEXT = "This account is closed, so the amount can't be changed.";

/** The clock of these tests: today is 12 Dec 2026. */
export function setDecemberClock() {
  beforeEach(() => {
    vi.useFakeTimers({ shouldAdvanceTime: true, toFake: ['Date'] });
    vi.setSystemTime(new Date('2026-12-12T15:00:00Z'));
  });
  afterEach(() => {
    vi.useRealTimers();
  });
}

/** Closes an Account as another tab would. */
export const closeAccount = (id: string): Statement => ({
  sql: `UPDATE accounts SET is_closed = 1, updated_at = updated_at + 1 WHERE id = ?`,
  params: [id],
});

export const LOAN_ACCOUNT_CLOSED: Statement[] = [closeAccount('acc-bank')];

/** The first Entry stands on a Closed Account; the Loan's own Account stays open. */
export const FIRST_ENTRY_ACCOUNT_CLOSED: Statement[] = [
  accountStatement(testAccount({ id: 'acc-old' as AccountId, name: 'Old', isClosed: true })),
  {
    sql: `UPDATE entries SET account_id = 'acc-old' WHERE loan_id = 'l1' AND kind = 'loan-principal'`,
    params: [],
  },
];

interface Query {
  query: <T extends Record<string, string | number | null>>(sql: string) => Promise<T[]>;
}

/** An Account's balance in cents, from its Posted Entries (opening balance 0). */
export const balanceOf = async (app: Query, id: string) =>
  (
    await app.query<{ total: number }>(
      `SELECT coalesce(sum(CASE direction WHEN 'inflow' THEN amount ELSE -amount END), 0) AS total
       FROM entries WHERE account_id = '${id}' AND status = 'posted'`,
    )
  )[0]?.total;

export const openClosedLoan = (plan: Partial<Loan> = {}, more = LOAN_ACCOUNT_CLOSED) =>
  openAccountLoan(plan, more);

type App = Awaited<ReturnType<typeof openAccountLoan>>;

/** What stands under "Loan amount" that a person could edit. */
export function editableAmounts(app: App): Element[] {
  const editor = app.editor();
  const name = 'Loan amount';
  return [
    ...editor.queryAllByRole('textbox', { name }),
    ...editor.queryAllByRole('spinbutton', { name }),
    ...editor.queryAllByRole('combobox', { name }),
    ...editor
      .queryAllByLabelText(name)
      .filter((one) => one.matches('input, textarea, select, [contenteditable="true"]')),
  ];
}
