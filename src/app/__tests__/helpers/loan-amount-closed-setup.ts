/** #707: the Account Loan `l1` of 50,000.00 and the ways its amount gets locked. */
import type { Statement } from '@/db';
import { accountStatement, testAccount } from '@/db/testing';
import type { AccountId, Loan } from '@/domain';
import { screen } from '@testing-library/react';
import { afterEach, beforeEach, expect, vi } from 'vitest';

import { openAccountLoan } from './loan-amount-save-setup';
import { CHANGED } from './loan-edit-app';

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

export const ROW_NOTE =
  "This loan started in a closed account, so lent or borrowed, where the money started and the currency can't be changed.";

/** A second open Account in the Loan's currency. */
export const SAVINGS = accountStatement(
  testAccount({ id: 'acc-two' as AccountId, name: 'Savings' }),
);

/** Opens the Account picker and gives the names of the Accounts it offers. */
export async function offeredAccounts(app: App) {
  await app.user.click(app.editor().getByRole('combobox', { name: 'Account' }));
  const options = await screen.findAllByRole('option');
  return options.map((one) => one.textContent);
}

export async function moveToSavings(app: App) {
  await app.user.click(app.editor().getByRole('combobox', { name: 'Account' }));
  await app.user.click(await screen.findByRole('option', { name: /^Savings/ }));
}

/** One refusal that names the Loan, why, and every field that stays. Gives the sentence. */
export function expectClosedRefusal(said: string[]) {
  expect(said).toHaveLength(1);
  const [text = ''] = said;
  expect(text).not.toBe(CHANGED('Car loan'));
  expect(text).toMatch(/Car loan\b.*\baccount is closed\b/i);
  expect(text).toMatch(/\bamount\b/i);
  expect(text).toMatch(/\blent or borrowed\b/i);
  expect(text).toMatch(/\bwhere the money started\b/i);
  expect(text).toMatch(/\bcurrency\b/i);
  return text;
}
