/** #707: the amount of a saved Account Loan is fixed while its Account is closed (ADR 0015). */
import { describe, expect, it } from 'vitest';

import { HOME_BOOK_ID, utcMillis, type Book, type CategoryId, type Loan } from '../..';
import { account } from '../../__tests__/standard-entry-fixtures';
import {
  answerLoanEdit,
  checkLoanEdit,
  loanAmountLocked,
  type LoanEditLists,
  type LoanEditRead,
} from '../loan-edit-check';
import { day, loan, m } from './loan-fixtures';

const START = day('2027-01-01');
const acc = account();
const other = account({ id: 'acc2' as typeof acc.id });
const home = { id: HOME_BOOK_ID, isArchived: false } as Book;
const listsWith = (...closed: string[]): LoanEditLists => ({
  accounts: [acc, other].map((one) => ({ ...one, isClosed: closed.includes(one.id) })),
  books: [home],
});

/** 1,000.00 from the Account `acc1`; nothing paid. */
const base = loan({ startMode: 'account', accountId: acc.id });

/** The saved Loan, its start row standing on `rowOn`. */
function read(rowOn = acc.id): LoanEditRead {
  return {
    sums: { loan: base, started: 100000, paid: 0, forgiven: 0, paymentsMade: 0, otherRows: 0 },
    startRow: { amount: m(100000), occurredOn: START, accountId: rowOn },
    waiting: [],
    createdAt: utcMillis(1),
    updatedAt: utcMillis(10),
  };
}

const wishOf = (over: Partial<Loan>) => ({ loan: { ...base, ...over }, startOn: START });
const locked = { ok: false, error: { reason: 'account-closed' } };

/** The two ways the amount is locked: which Account is closed, and where the start row is. */
const CASES = [
  ['the Loan’s Account is closed', acc.id, acc.id],
  ['only the first Entry’s Account is closed', other.id, other.id],
] as const;

describe('loanAmountLocked', () => {
  const lockedFor = (row: { accountId: typeof acc.id } | null, ...closed: string[]) =>
    loanAmountLocked(base, row, listsWith(...closed).accounts);

  it('holds when the Loan’s Account is closed', () => {
    expect(lockedFor({ accountId: acc.id }, acc.id)).toBe(true);
  });

  it('holds when only the first Entry’s Account is closed', () => {
    expect(lockedFor({ accountId: other.id }, other.id)).toBe(true);
  });

  it('does not hold while both are open', () => {
    expect(lockedFor({ accountId: other.id })).toBe(false);
  });

  it('never holds for a No-account Loan', () => {
    const none = loan({ startMode: 'none', accountId: null, countedCategoryId: 'c' as CategoryId });
    expect(loanAmountLocked(none, null, listsWith(acc.id, other.id).accounts)).toBe(false);
  });

  it('holds with no start row while the Loan’s Account is closed', () => {
    expect(lockedFor(null, acc.id)).toBe(true);
  });
});

describe.each(CASES)('checkLoanEdit: %s', (_, rowOn, closed) => {
  const check = (over: Partial<Loan>) =>
    checkLoanEdit(wishOf(over), read(rowOn), listsWith(closed));

  it('refuses a changed amount', () => {
    expect(check({ principal: m(120000) })).toEqual(locked);
  });

  it('passes a new name with the same amount', () => {
    expect(check({ name: 'Car' })).toMatchObject({ ok: true, value: { name: 'Car' } });
  });

  it('refuses a new amount also when the same save moves the Loan to an open Account', () => {
    const open = closed === other.id ? acc.id : other.id;
    expect(check({ principal: m(120000), accountId: open })).toEqual(locked);
  });
});

describe.each(CASES)('answerLoanEdit, closed after the first plan: %s', (_, rowOn, closed) => {
  const answer = (over: Partial<Loan>, now: LoanEditLists) => {
    const wish = wishOf(over);
    const first = read(rowOn);
    const written = checkLoanEdit(wish, first, listsWith());
    if (!written.ok) throw new Error(written.error.reason);
    const sent = { wish, first, written: written.value, ownMarker: false };
    return answerLoanEdit(sent, read(rowOn), now);
  };

  it('refuses a changed amount', () => {
    expect(answer({ principal: m(120000) }, listsWith(closed))).toEqual({
      answer: 'refused',
      refusal: { reason: 'account-closed' },
    });
  });

  it('plans a new name', () => {
    expect(answer({ name: 'Car' }, listsWith(closed))).toMatchObject({
      answer: 'plan',
      loan: { name: 'Car', principal: 100000 },
    });
  });

  it('plans a changed amount while the Accounts stay open', () => {
    expect(answer({ principal: m(120000) }, listsWith())).toMatchObject({
      answer: 'plan',
      loan: { principal: 120000 },
    });
  });
});
