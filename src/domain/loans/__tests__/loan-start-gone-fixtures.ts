/** #700: a Loan of 1,150.00 whose start is deleted, so 200.00 lent on March 1 is first. */
import { HOME_BOOK_ID, utcMillis, type Book, type BookId, type CategoryId, type Loan } from '../..';
import { account } from '../../__tests__/standard-entry-fixtures';
import type { LoanEditLists, LoanEditRead, LoanEditWish } from '../loan-edit-check';
import type { LoanSums } from '../loan-edit-plan';
import { day, loan, m } from './loan-fixtures';

export const MARCH_1 = day('2026-03-01');
export const JANUARY_10 = day('2026-01-10');
export const acc = account();
export const otherAccount = account({ id: 'acc2' as typeof acc.id });
export const STUDIO = 'studio' as BookId;
const books = [HOME_BOOK_ID, STUDIO].map((id) => ({ id, isArchived: false }) as Book);

export const lists = (...closed: string[]): LoanEditLists => ({
  accounts: [acc, otherAccount].map((one) => ({ ...one, isClosed: closed.includes(one.id) })),
  books,
});

export const storeFinanced = (over: Partial<Loan> = {}): Loan =>
  loan({
    name: 'Equipment',
    direction: 'borrowed',
    principal: m(20000),
    startMode: 'none',
    countedCategoryId: 'costs' as CategoryId,
    ...over,
  });

export const fromAccount = (over: Partial<Loan> = {}): Loan =>
  loan({ principal: m(20000), startMode: 'account', accountId: acc.id, ...over });

export const BOTH_MODES = [
  ['a Loan with no Account', storeFinanced],
  ['an Account Loan', fromAccount],
] as const;

/**
 * The read of a Loan whose start is gone: the Loan in `sums` has the first row's amount (200.00),
 * `storedPrincipal` is the Loan's own (1,150.00).
 */
export function goneRead(
  first: Loan,
  sums: Partial<LoanSums> = {},
  rest: Partial<LoanEditRead> = {},
): LoanEditRead {
  return {
    sums: {
      loan: first,
      started: first.principal,
      paid: 0,
      forgiven: 0,
      paymentsMade: 0,
      otherRows: 0,
      ...sums,
    },
    startRow: { amount: first.principal, occurredOn: MARCH_1, accountId: first.accountId },
    waiting: [],
    createdAt: utcMillis(1),
    updatedAt: utcMillis(10),
    storedPrincipal: m(115000),
    ...rest,
  };
}

/** What the form sends for `first`: the fields shown, with `over` typed into them. */
export const wishFor = (
  first: Loan,
  over: Partial<Loan> = {},
  startOn = MARCH_1,
): LoanEditWish => ({ loan: { ...first, ...over }, startOn });
