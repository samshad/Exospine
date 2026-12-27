import { describe, expect, it } from 'vitest';
import {
  HOME_BOOK_ID,
  parseLoanId,
  countBelowDoneText,
  SERIES_PERIOD_CAP,
  TOO_LARGE,
  validateLoan,
  type Book,
  type BookId,
  type Loan,
  type RunningSum,
  type StoredPlan,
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

/** 10,000.00 over 12 from an Account, with an interest Category and 833.37 each time. */
const withInterest = (over: Partial<Loan> = {}) =>
  fixtureLoan({
    currency: USD,
    startMode: 'account',
    accountId: checking.id,
    principal: m(1000000),
    planKind: 'installments',
    installmentCount: 12,
    intervalCount: 1,
    intervalUnit: 'monthly',
    firstDueDate: day('2026-04-01'),
    interestCategoryId: category('interest').id,
    installmentPaymentAmount: m(83337),
    ...over,
  });

/** The saved plan of `saved` with 12 waiting, nothing paid and no interest yet. */
const storedOf = (saved: Loan = withInterest(), over: Partial<StoredPlan> = {}): StoredPlan => ({
  planKind: saved.planKind,
  installmentCount: saved.installmentCount,
  firstDueDate: saved.firstDueDate,
  principal: saved.principal,
  startDate: ctx.startDate,
  paymentsMade: 0,
  waiting: 12,
  restores: null,
  plan: saved,
  interestPaid: 0,
  hasInterest: false,
  ...over,
});

const edit = (next: Loan, stored = storedOf(), floor: RunningSum = 0n) =>
  validateLoan(next, { ...ctx, floor, stored });

describe('validateLoan: each payment is large enough (story 41)', () => {
  it('refuses 833.36 for 10,000.00 over 12 and saves 833.37', () => {
    const next = (cents: number) =>
      validateLoan(withInterest({ installmentPaymentAmount: m(cents) }), ctx);
    expect(next(83336)).toEqual(['payment-below-share']);
    expect(next(83337)).toEqual([]);
  });

  it('asks on a saved plan when only the amount paid each time changed', () => {
    expect(edit(withInterest({ installmentPaymentAmount: m(83336) }))).toEqual([
      'payment-below-share',
    ]);
  });

  it('asks when the amount lent changed', () => {
    expect(edit(withInterest({ principal: m(1000100) }))).toEqual(['payment-below-share']);
  });

  it('shares what is left over the payments still to make', () => {
    // 5,000.00 left over 6: the last one is 833.35.
    const stored = storedOf(withInterest(), { paymentsMade: 6, waiting: 6 });
    const next = (cents: number) =>
      edit(withInterest({ installmentPaymentAmount: m(cents) }), stored, 500000n);
    expect(next(83335)).toEqual([]);
    expect(next(83334)).toEqual(['payment-below-share']);
  });

  /** Saved with 500.00 each time, which is below the share: an uneven plan. */
  const uneven = withInterest({ installmentPaymentAmount: m(50000) });
  const changed = { ...uneven, installmentPaymentAmount: m(50001) };

  it('takes a new name on an uneven plan (story 42)', () => {
    expect(edit({ ...uneven, name: 'Car' }, storedOf(uneven))).toEqual([]);
  });

  it('is not asked when the floor is too large', () => {
    expect(edit(changed, storedOf(uneven), TOO_LARGE)).toEqual([]);
  });

  it('is not asked when nothing is left', () => {
    expect(edit(changed, storedOf(uneven), 1000000n)).toEqual([]);
  });

  it('is not asked with no count, or one that is no whole number', () => {
    for (const installmentCount of [null, 2.5]) {
      expect(edit({ ...changed, installmentCount }, storedOf(uneven))).toEqual([
        'installment-count-required',
      ]);
    }
  });

  it('is not asked when the count leaves no payment to make', () => {
    const stored = storedOf(uneven, { paymentsMade: 3, waiting: 9 });
    for (const installmentCount of [2, 3]) {
      expect(edit({ ...changed, installmentCount }, stored)).toEqual(['count-below-done']);
    }
  });

  it('is not asked on an archived Loan', () => {
    expect(edit(changed, storedOf(uneven, { restores: 12, waiting: 0 }))).toEqual([]);
  });
});

describe('validateLoan: interest only where it belongs', () => {
  const counted = {
    startMode: 'none',
    accountId: null,
    countedCategoryId: category('transport').id,
  } as const;

  it.each<[string, Partial<Loan>]>([
    ['an interest Category on a No-account Loan', { ...counted, installmentPaymentAmount: null }],
    [
      'an amount paid each time on a No-account Loan',
      { ...counted, interestCategoryId: null, installmentPaymentAmount: m(90000) },
    ],
    ['an amount paid each time on a Flexible Loan', { planKind: 'flexible' }],
  ])('refuses %s', (_, over) => {
    expect(validateLoan(withInterest(over), ctx)).toContain('interest-not-allowed');
  });

  it('keeps the interest Category of a Flexible Loan', () => {
    const flexible = { planKind: 'flexible', installmentPaymentAmount: null } as const;
    expect(validateLoan(withInterest(flexible), ctx)).toEqual([]);
  });

  it('asks for the interest Category with an amount paid each time', () => {
    const bare = withInterest({ interestCategoryId: null, installmentPaymentAmount: m(83336) });
    expect(validateLoan(bare, ctx)).toEqual(['interest-category-required', 'payment-below-share']);
  });
});

describe('validateLoan: an interest Category in use stays', () => {
  const none = { interestCategoryId: null, installmentPaymentAmount: null } as const;
  const cleared = withInterest(none);
  const inUse = ['interest-category-in-use'];
  const onlyWaiting = { interestPaid: 0, hasInterest: true };
  const flexible = { planKind: 'flexible', installmentCount: null } as const;

  it('refuses while a posted payment has interest', () => {
    for (const interestPaid of [m(4667), TOO_LARGE] as const) {
      const stored = storedOf(withInterest(), { interestPaid, hasInterest: true });
      expect(edit(cleared, stored)).toEqual(inUse);
    }
  });

  it('saves it cleared with the amount paid each time, when only waiting rows have interest', () => {
    expect(edit(cleared, storedOf(withInterest(), onlyWaiting))).toEqual([]);
  });

  it('saves it cleared with a new amount lent, which replaces the waiting rows', () => {
    const stored = storedOf(cleared, onlyWaiting);
    expect(edit({ ...cleared, principal: m(900000) }, stored)).toEqual([]);
  });

  it('refuses it cleared alone while a waiting payment has interest', () => {
    const saved = withInterest({ installmentPaymentAmount: null });
    expect(edit(cleared, storedOf(saved, onlyWaiting))).toEqual(inUse);
  });

  it('refuses on a Flexible Loan, whose waiting payments stay with a new amount', () => {
    // One waiting payment of 880.00 with 46.67 interest.
    const saved = withInterest({ ...flexible, installmentPaymentAmount: null });
    const next = { ...saved, interestCategoryId: null, principal: m(900000) };
    expect(edit(next, storedOf(saved, { ...onlyWaiting, waiting: 1 }))).toEqual(inUse);
  });

  it('saves it on a Loan turned Flexible, which drops the waiting rows', () => {
    const next = withInterest({ ...none, ...flexible });
    expect(edit(next, storedOf(withInterest(), onlyWaiting))).toEqual([]);
  });

  it('takes another interest Category', () => {
    const other = withInterest({ interestCategoryId: category('fees').id });
    const stored = storedOf(withInterest(), { interestPaid: m(4667), hasInterest: true });
    expect(edit(other, stored)).toEqual([]);
  });
});
