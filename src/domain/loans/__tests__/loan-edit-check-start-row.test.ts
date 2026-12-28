/** #707: what else a Closed Account fixes: side, currency, start mode, and where the row stays. */
import { describe, expect, it } from 'vitest';

import { HOME_BOOK_ID, utcMillis, type Book, type CategoryId, type Loan } from '../..';
import { account } from '../../__tests__/standard-entry-fixtures';
import {
  answerLoanEdit,
  checkLoanEdit,
  startRowAccount,
  startRowOnClosedAccount,
  type LoanEditLists,
  type LoanEditRead,
} from '../loan-edit-check';
import { day, EUR, loan, m } from './loan-fixtures';

const START = day('2027-01-01');
const acc = account();
const old = account({ id: 'acc2' as typeof acc.id });
const spare = account({ id: 'acc3' as typeof acc.id });
const euro = account({ id: 'acc-eur' as typeof acc.id, currency: EUR });
const home = { id: HOME_BOOK_ID, isArchived: false } as Book;
const listsWith = (...closed: string[]): LoanEditLists => ({
  accounts: [acc, old, spare, euro].map((one) => ({ ...one, isClosed: closed.includes(one.id) })),
  books: [home],
});

/** 1,000.00 from the Account `acc1`; nothing paid. */
const base = loan({ startMode: 'account', accountId: acc.id });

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

/** Where the first Entry stands and which Account is closed. */
const CASES = [
  ['the Loan’s Account is closed', acc.id, acc.id],
  ['only the first Entry’s Account is closed', old.id, old.id],
] as const;

const FIXED: [string, Partial<Loan>][] = [
  ['side', { direction: 'borrowed' }],
  ['currency', { currency: EUR, accountId: euro.id }],
  ['start mode', { startMode: 'none', accountId: null, countedCategoryId: 'c' as CategoryId }],
];

describe('startRowOnClosedAccount', () => {
  const on = (rowOn: typeof acc.id | null, ...closed: string[]) =>
    startRowOnClosedAccount(
      base,
      rowOn === null ? null : { accountId: rowOn },
      listsWith(...closed).accounts,
    );

  it('holds while the first Entry stands on a Closed Account', () => {
    expect(on(old.id, old.id)).toBe(true);
    expect(on(acc.id, acc.id)).toBe(true);
  });

  it('does not hold while the first Entry’s Account is open', () => {
    expect(on(old.id, acc.id)).toBe(false);
    expect(on(acc.id)).toBe(false);
  });

  it('does not hold with no start row', () => {
    expect(on(null, acc.id)).toBe(false);
  });
});

describe('startRowAccount', () => {
  const after = (rowOn: typeof acc.id, ...closed: string[]) =>
    startRowAccount(
      { accountId: spare.id },
      base,
      { accountId: rowOn },
      listsWith(...closed).accounts,
    );

  it.each(CASES)('keeps the row where it is while %s', (_, rowOn, closed) => {
    expect(after(rowOn, closed)).toBe(rowOn);
  });

  it('follows the Loan’s new Account while the row’s Account is open', () => {
    expect(after(acc.id)).toBe('acc3');
  });
});

describe.each(CASES)('checkLoanEdit while %s', (_, rowOn, closed) => {
  const check = (over: Partial<Loan>, lists = listsWith(closed)) =>
    checkLoanEdit(wishOf(over), read(rowOn), lists);

  it.each(FIXED)('refuses a changed %s', (_name, over) => {
    expect(check(over)).toEqual({ ok: false, error: { reason: 'account-closed' } });
  });

  it('takes a move to another open Account in the same currency', () => {
    expect(check({ accountId: spare.id })).toMatchObject({
      ok: true,
      value: { accountId: 'acc3', principal: 100000 },
    });
  });

  it.each(FIXED)('takes a changed %s while the Accounts are open', (_name, over) => {
    expect(check(over, listsWith())).toMatchObject({ ok: true, value: over });
  });
});

describe.each(CASES)('answerLoanEdit, closed after the first read: %s', (_, rowOn, closed) => {
  const answer = (over: Partial<Loan>, now: LoanEditLists) => {
    const wish = wishOf(over);
    const first = read(rowOn);
    const written = checkLoanEdit(wish, first, listsWith());
    if (!written.ok) throw new Error(written.error.reason);
    const sent = { wish, first, written: written.value, ownMarker: false };
    return answerLoanEdit(sent, read(rowOn), now);
  };

  it.each(FIXED)('refuses a changed %s', (_name, over) => {
    expect(answer(over, listsWith(closed))).toEqual({
      answer: 'refused',
      refusal: { reason: 'account-closed' },
    });
  });

  it.each(FIXED)('plans a changed %s while the Accounts stay open', (_name, over) => {
    expect(answer(over, listsWith())).toMatchObject({ answer: 'plan', loan: over });
  });
});
