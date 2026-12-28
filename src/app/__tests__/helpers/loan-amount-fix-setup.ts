/** Saved Account Loans for the correction of a mistyped "Loan amount" (#707). */
import type { Statement } from '@/db';
import { accountStatement, entrySeed, testAccount, testEntry } from '@/db/testing';
import type { AccountId, CategoryId, CivilDate, EntryId, Loan, MinorUnits } from '@/domain';
import { screen, within } from '@testing-library/react';
import { afterEach, beforeEach, vi } from 'vitest';

import { openKeptApp } from './kept-app';
import { savedLoan } from './loan-editor-setup';

/** The clock of these tests: today is 12 Dec 2026. */
export function setLoanClock() {
  beforeEach(() => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    vi.setSystemTime(new Date('2026-12-12T15:00:00Z'));
  });
  afterEach(() => {
    vi.useRealTimers();
  });
}

export const NOTE = 'To borrow or lend more, use the loan page.';
export const EDIT_PATH = '/plan/loans/loan-1/edit';

export const CHEQUING = testAccount({ id: 'acc-chq' as AccountId, name: 'Chequing' });

/** A Loan put into Chequing (opening balance 0), with its start row on 1 Dec 2026. */
export const accountLoan = (over: Partial<Loan> = {}): Statement[] => [
  accountStatement(CHEQUING),
  ...savedLoan({
    direction: 'borrowed',
    startMode: 'account',
    accountId: CHEQUING.id,
    countedCategoryId: null,
    ...over,
  }),
];

export const installments = (count: number, firstDue: string): Partial<Loan> => ({
  planKind: 'installments',
  installmentCount: count,
  intervalCount: 1,
  intervalUnit: 'monthly',
  firstDueDate: firstDue as CivilDate,
});

/** A Posted payment from or into Chequing on 5 Dec 2026. */
export const chequingPayment = (cents: number, direction: 'inflow' | 'outflow' = 'outflow') =>
  entrySeed([
    testEntry({
      id: 'pay-1' as EntryId,
      kind: 'loan-payment',
      loanId: 'loan-1',
      accountId: CHEQUING.id,
      categoryId: 'cat-transport' as CategoryId,
      direction,
      amount: cents as MinorUnits,
      occurredOn: '2026-12-05' as CivilDate,
    }),
  ]);

/** Turns the waiting Installment of 5 Dec 2026 into a payment made. */
export const firstPaid: Statement = {
  sql: `UPDATE entries SET status = 'posted', due_on = NULL, schedule_kind = NULL
    WHERE loan_id = 'loan-1' AND status = 'scheduled' AND occurred_on = '2026-12-05'`,
  params: [],
};

/** The whole app with the editor of the Loan `loan-1` open and read. */
export async function openFix(seed: readonly Statement[]) {
  const app = await openKeptApp(EDIT_PATH, seed);
  await screen.findByDisplayValue('Loan to Sam');
  await app.settle();
  const editor = () => within(screen.getByRole('dialog', { name: 'Edit loan' }));
  const amount = () => editor().getByLabelText<HTMLInputElement>('Loan amount');
  return {
    ...app,
    editor,
    amount,
    /** Replaces what stands in "Loan amount"; an empty `text` leaves it empty. */
    typeAmount: async (text: string) => {
      await app.user.clear(amount());
      if (text !== '') await app.user.type(amount(), text);
      await app.user.tab();
    },
    save: async () => {
      await app.user.click(editor().getByRole('button', { name: /^Save$/ }));
      await app.settle();
    },
    /** Every row of the Loan, oldest first. */
    rows: () =>
      app.query<{
        kind: string;
        status: string;
        direction: string;
        amount: number;
        interest: number | null;
        occurred_on: string;
        account_id: string | null;
      }>(
        `SELECT kind, status, direction, amount, loan_interest_amount AS interest, occurred_on,
          account_id FROM entries WHERE loan_id = 'loan-1' ORDER BY occurred_on, id`,
      ),
    principal: async () =>
      (await app.query<{ principal: number }>("SELECT principal FROM loans WHERE id = 'loan-1'"))[0]
        ?.principal,
  };
}

export type FixApp = Awaited<ReturnType<typeof openFix>>;

export const waitingOf = async (app: FixApp) =>
  (await app.rows()).filter((row) => row.status === 'scheduled');
