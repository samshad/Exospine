import type { Entry } from './entries/entry';
import type { Loan } from './loans/loan';

/** The rules a write must keep, looked at just before it commits (`db/worker/ledger-check.ts`). */
export type RefusedCode = 'account-gone' | 'transfer-broken';

/** One row of the refused write, read before the rollback, to name it to the person. */
export type RefusedItem =
  | ({ type: 'entry' } & Pick<
      Entry,
      'title' | 'amount' | 'currency' | 'occurredOn' | 'categoryId' | 'transferGroup'
    >)
  | ({ type: 'loan' } & Pick<Loan, 'name'>);

export interface Refusal {
  code: RefusedCode;
  item: RefusedItem;
  /** What else the write touched, rolled back too: Entries and Loans, a Transfer counted once. */
  others: number;
}

/** Why a refused write was not saved, as the person reads it: at the press, or later. */
export const REFUSED_WRITE_TEXT: Readonly<Record<RefusedCode, string>> = {
  'account-gone': 'Its account no longer exists.',
  'transfer-broken': 'The two sides of the transfer would no longer match.',
};
