import { describe, expect, it } from 'vitest';
import {
  HOME_BOOK_ID,
  parseLoanId,
  countBelowDoneText,
  SERIES_PERIOD_CAP,
  validateLoan,
  type Book,
  type BookId,
} from '../..';
import { account, category } from '../../__tests__/standard-entry-fixtures';
import { day, loan as fixtureLoan, m, USD, EUR } from './loan-fixtures';

const home: Book = {
  id: HOME_BOOK_ID,
  name: 'Home',
  kind: 'personal',
  colour: null,
  icon: null,
  sortOrder: 0,
  isDefault: true,
  isArchived: false,
};
const checking = account();
const ctx = {
  startDate: day('2026-03-01'),
  floor: 0n,
  termMonths: null,
  accounts: [checking],
  books: [home],
};
/** A No-account Loan with its counted Category, valid unless changed. */
const loan = (over: Parameters<typeof fixtureLoan>[0] = {}) =>
  fixtureLoan({ countedCategoryId: category('transport').id, ...over });

describe('parseLoanId', () => {
  it('accepts an id shape and refuses the rest', () => {
    expect(parseLoanId('loan_1').ok).toBe(true);
    expect(parseLoanId('').ok).toBe(false);
    expect(parseLoanId('a b').ok).toBe(false);
  });
});

describe('validateLoan (story 73)', () => {
  it('passes a good Flexible Loan', () => {
    expect(validateLoan(loan(), ctx)).toEqual([]);
  });

  it('asks for a name and an amount above zero', () => {
    expect(validateLoan(loan({ name: '  ', principal: m(0) }), ctx)).toEqual([
      'name-required',
      'amount-not-positive',
    ]);
  });

  it('asks for at least what was already paid or forgiven', () => {
    const edit = { ...ctx, floor: 60000n };
    expect(validateLoan(loan({ principal: m(50000) }), edit)).toEqual(['amount-below-settled']);
    expect(validateLoan(loan({ principal: m(60000) }), edit)).toEqual([]);
  });

  it('asks for 1 or more months in a custom term', () => {
    for (const termMonths of [0, -2, 1.5, Number.NaN]) {
      expect(validateLoan(loan(), { ...ctx, termMonths })).toEqual(['term-invalid']);
    }
    expect(validateLoan(loan(), { ...ctx, termMonths: 12 })).toEqual([]);
  });

  it('asks for the number of payments on an Installments Loan only', () => {
    const base = { planKind: 'installments', currency: USD } as const;
    for (const installmentCount of [null, 0, 2.5, SERIES_PERIOD_CAP + 1]) {
      expect(validateLoan(loan({ ...base, installmentCount }), ctx)).toEqual([
        'installment-count-required',
      ]);
    }
    expect(validateLoan(loan({ ...base, installmentCount: 6 }), ctx)).toEqual([]);
    expect(validateLoan(loan({ installmentCount: null }), ctx)).toEqual([]);
  });

  it('asks for fewer payments when a share of what is left would be under one Minor Unit', () => {
    const plan = (principal: number, installmentCount: number, settled = 0) =>
      validateLoan(loan({ planKind: 'installments', principal: m(principal), installmentCount }), {
        ...ctx,
        floor: BigInt(settled),
      });
    expect(plan(2, 4)).toEqual(['installment-count-required']);
    expect(plan(15, 10)).toEqual(['installment-count-required']);
    expect(plan(100, 4, 98)).toEqual(['installment-count-required']);
    expect(plan(100, 4, 96)).toEqual([]);
    expect(plan(100, 4, 100)).toEqual([]);
  });

  it('refuses a target date before the start date, on a Flexible Loan only', () => {
    const before = day('2026-02-28');
    expect(validateLoan(loan({ targetDate: before }), ctx)).toEqual(['target-before-start']);
    expect(validateLoan(loan({ targetDate: day('2026-03-01') }), ctx)).toEqual([]);
    const plan = loan({ planKind: 'installments', installmentCount: 3, targetDate: before });
    expect(validateLoan(plan, ctx)).toEqual([]);
  });

  it('a No-account Loan needs its counted Category', () => {
    expect(validateLoan(loan({ countedCategoryId: null }), ctx)).toEqual(['category-required']);
  });

  it('an account Loan needs an open Account in its currency, and no counted Category', () => {
    const lent = { startMode: 'account', countedCategoryId: null } as const;
    expect(validateLoan(loan({ ...lent, accountId: checking.id }), ctx)).toEqual([]);
    expect(validateLoan(loan({ ...lent, accountId: null }), ctx)).toEqual(['account-required']);
    expect(
      validateLoan(loan({ ...lent, accountId: account({ id: 'x' as never }).id }), ctx),
    ).toEqual(['account-missing']);
    expect(validateLoan(loan({ ...lent, accountId: checking.id, currency: EUR }), ctx)).toEqual([
      'account-currency-differs',
    ]);
    const closed = { ...ctx, accounts: [account({ isClosed: true })] };
    expect(validateLoan(loan({ ...lent, accountId: checking.id }), closed)).toEqual([
      'account-closed',
    ]);
    // The Account the saved Loan already uses stays valid after it closes.
    expect(
      validateLoan(loan({ ...lent, accountId: checking.id }), {
        ...closed,
        storedAccountId: checking.id,
      }),
    ).toEqual([]);
    expect(validateLoan(loan({ startMode: 'account', accountId: checking.id }), ctx)).toEqual([
      'category-not-allowed',
    ]);
  });

  it('the Book must exist and not be archived', () => {
    expect(validateLoan(loan(), { ...ctx, books: [] })).toEqual(['book-missing']);
    expect(validateLoan(loan(), { ...ctx, books: [{ ...home, isArchived: true }] })).toEqual([
      'book-missing',
    ]);
  });

  it('a saved Loan keeps its own archived Book, but takes no other archived one', () => {
    const shop: Book = { ...home, id: 'shop' as BookId, isDefault: false, isArchived: true };
    const books = [home, shop, { ...shop, id: 'older' as BookId }];
    const saved = { ...ctx, books, storedBookId: shop.id };
    expect(validateLoan(loan({ bookId: shop.id }), saved)).toEqual([]);
    expect(validateLoan(loan({ bookId: home.id }), saved)).toEqual([]);
    expect(validateLoan(loan({ bookId: 'older' as BookId }), saved)).toEqual(['book-missing']);
    expect(validateLoan(loan({ bookId: shop.id }), { ...ctx, books })).toEqual(['book-missing']);
    // A Book that is gone stays a problem, also for the Loan that was in it.
    expect(validateLoan(loan({ bookId: shop.id }), { ...saved, books: [home] })).toEqual([
      'book-missing',
    ]);
  });
});

describe('validateLoan editing a plan with payments made', () => {
  const base = {
    planKind: 'installments' as const,
    installmentCount: 12,
    firstDueDate: day('2027-01-10'),
  };
  const stored = {
    planKind: 'installments' as const,
    installmentCount: 12,
    firstDueDate: day('2027-01-10'),
    principal: m(100000),
    startDate: null,
    paymentsMade: 3,
    waiting: 9,
    restores: null,
  };
  const check = (over: Parameters<typeof loan>[0]) =>
    validateLoan(loan({ ...base, ...over }), { ...ctx, stored });

  it('refuses a count not above the payments made', () => {
    expect(check({ installmentCount: 3 })).toEqual(['count-below-done']);
    expect(check({ installmentCount: 4 })).toEqual([]);
    expect(check({})).toEqual([]);
  });

  it('words the refusal with the number made, singular for one', () => {
    expect(countBelowDoneText(3)).toBe('Enter more than the 3 payments already made.');
    expect(countBelowDoneText(1)).toBe('Enter more than the 1 payment already made.');
  });

  it('locks the first due date once a payment exists, and not before', () => {
    expect(check({ firstDueDate: day('2027-02-10') })).toEqual(['first-due-locked']);
    const none = { ...ctx, stored: { ...stored, paymentsMade: 0 } };
    expect(validateLoan(loan({ ...base, firstDueDate: day('2027-02-10') }), none)).toEqual([]);
  });

  it('a Flexible Loan with payments turned Installments sets its first due date and a count above them', () => {
    const flexible = {
      ...ctx,
      stored: {
        planKind: 'flexible' as const,
        installmentCount: null,
        firstDueDate: null,
        principal: m(100000),
        startDate: null,
        paymentsMade: 3,
        waiting: 0,
        restores: null,
      },
    };
    const turned = (over: Parameters<typeof loan>[0]) =>
      validateLoan(loan({ ...base, firstDueDate: day('2027-06-10'), ...over }), flexible);
    expect(turned({})).toEqual([]);
    expect(turned({ installmentCount: 3 })).toEqual(['count-below-done']);
  });
});
