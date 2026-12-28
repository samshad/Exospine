import { describe, expect, it } from 'vitest';

import {
  HOME_BOOK_ID,
  utcMillis,
  type Book,
  type CategoryId,
  type EntryId,
  type Loan,
} from '../..';
import { account } from '../../__tests__/standard-entry-fixtures';
import {
  answerLoanEdit,
  checkLoanEdit,
  keepsStoredPayment,
  type LoanEditLists,
  type LoanEditRead,
  type LoanEditWish,
} from '../loan-edit-check';
import { day, EUR, loan, m } from './loan-fixtures';

const START = day('2027-01-01');
const DUE = ['2027-02-10', '2027-03-10', '2027-04-10', '2027-05-10'];
const acc = account();
const other = account({ id: 'acc2' as typeof acc.id });
const home = { id: HOME_BOOK_ID, isArchived: false } as Book;
const lists: LoanEditLists = { accounts: [acc, other], books: [home] };
const refused = (reason: string) => ({ answer: 'refused', refusal: { reason } });
const invalid = (problem: string) => ({
  answer: 'refused',
  refusal: { reason: 'invalid', problems: [problem] },
});

/** 1,000.00 in 4 Installments of 250.00, from an Account; nothing paid. */
const base = loan({
  startMode: 'account',
  accountId: acc.id,
  planKind: 'installments',
  installmentCount: 4,
  intervalCount: 1,
  intervalUnit: 'monthly',
  firstDueDate: day('2027-02-10'),
  monthlyPayment: m(25000),
});

function read(over: Partial<Loan> = {}, rest: Partial<LoanEditRead> = {}): LoanEditRead {
  const saved = { ...base, ...over };
  return {
    sums: {
      loan: saved,
      started: saved.principal,
      paid: 0,
      forgiven: 0,
      paymentsMade: 0,
      otherRows: 0,
    },
    startRow: { amount: saved.principal, occurredOn: START },
    waiting: DUE.map((on, i) => ({
      id: `i${String(i)}` as EntryId,
      dueOn: day(on),
      amount: m(25000),
      interest: null,
    })),
    createdAt: utcMillis(1),
    updatedAt: utcMillis(10),
    ...rest,
  };
}

/** The Loan after one payment: the first Installment is paid, `left` waits in the other three. */
function paid(amount: number, over: Partial<Loan> = {}): LoanEditRead {
  const before = read(over);
  const each = m((100000 - amount) / 3);
  return {
    ...before,
    sums: { ...before.sums, paid: amount, paymentsMade: 1, otherRows: 1 },
    waiting: before.waiting.slice(1).map((row) => ({ ...row, amount: each })),
  };
}

const wishOf = (over: Partial<Loan>, startOn = START): LoanEditWish => ({
  loan: { ...base, ...over },
  startOn,
});

/** The answer for an edit whose first plan was made on `first`, on the read `now`. */
function answer(
  over: Partial<Loan>,
  now: LoanEditRead | null,
  { first = read(), ownMarker = false, on = lists, startOn = START } = {},
) {
  const wish = wishOf(over, startOn);
  const written = checkLoanEdit(wish, first, on);
  if (!written.ok) throw new Error(written.error.reason);
  return answerLoanEdit({ wish, first, written: written.value, ownMarker }, now, on);
}

const later = { updatedAt: utcMillis(20) };
const noAccount: Partial<Loan> = {
  startMode: 'none',
  accountId: null,
  countedCategoryId: 'c' as CategoryId,
};

describe('answerLoanEdit: landed or planned again', () => {
  it('row 2, 9, 27: only a payment came in, so a new name is planned again', () => {
    expect(answer({ name: 'Car' }, paid(25000))).toMatchObject({
      answer: 'plan',
      loan: { name: 'Car' },
    });
  });

  it('row 3, 4: the edit is stored, also with a payment after it', () => {
    expect(answer({ name: 'Car' }, read({ name: 'Car' }, later))).toEqual({ answer: 'landed' });
    const after = { ...paid(25000, { name: 'Car' }), ...later };
    expect(answer({ name: 'Car' }, after)).toEqual({ answer: 'landed' });
  });

  it('row 3: a payment that is worked out never hides that it landed, a typed one counts', () => {
    const none = { name: 'Car', monthlyPayment: null };
    expect(answer({ name: 'Car' }, read(none, later))).toEqual({ answer: 'landed' });
    // The other way round: the plan works out 500.00, the row has none.
    const half = { installmentCount: 2, monthlyPayment: null };
    expect(answer({ installmentCount: 2 }, read(half, later))).toEqual({ answer: 'landed' });
    const typed = { monthlyPayment: m(12345), monthlyPaymentIsManual: true };
    const otherTyped = read({ ...typed, monthlyPayment: m(20000) }, later);
    expect(answer(typed, otherTyped)).toEqual(refused('changed'));
  });

  it('row 13: a marker of its own group proves it, also under a later edit', () => {
    const now = read({ name: 'Edit 2' }, later);
    expect(answer({ installmentCount: 2 }, now, { ownMarker: true })).toEqual({ answer: 'landed' });
  });

  it('row 22: the payment is worked out again on what is left, from no account', () => {
    const now = paid(40000, noAccount);
    const first = read(noAccount);
    expect(answer({ ...noAccount, installmentCount: 2 }, now, { first })).toMatchObject({
      answer: 'plan',
      loan: { installmentCount: 2, monthlyPayment: 60000 },
    });
  });

  it('row 23: a payment typed by hand stays as typed, from no account', () => {
    const typed = {
      ...noAccount,
      installmentCount: 2,
      monthlyPayment: m(12345),
      monthlyPaymentIsManual: true,
    };
    const first = read(noAccount);
    expect(answer(typed, paid(40000, noAccount), { first })).toMatchObject({
      answer: 'plan',
      loan: { monthlyPayment: 12345 },
    });
  });

  it('the list order as the only difference is planned again', () => {
    expect(answer({ name: 'Car' }, read({ sortOrder: 7 }, later)).answer).toBe('plan');
  });
});

describe('answerLoanEdit: refused', () => {
  it('row 7: the Loan is gone', () => {
    expect(answer({ name: 'Car' }, null)).toEqual(refused('gone'));
  });

  it('row 8: deleted and put back is changed, also with another list order', () => {
    const back = { createdAt: utcMillis(20), ...later };
    expect(answer({ name: 'Car' }, read({}, back))).toEqual(refused('changed'));
    expect(answer({ name: 'Car' }, read({ sortOrder: 7 }, back))).toEqual(refused('changed'));
  });

  it('row 12: another edit is never written over', () => {
    expect(answer({ name: 'Car' }, read({ name: 'Bike' }, later))).toEqual(refused('changed'));
    const moved = read(
      {},
      { ...later, startRow: { amount: m(100000), occurredOn: day('2027-01-05') } },
    );
    expect(answer({ name: 'Car' }, moved)).toEqual(refused('changed'));
  });

  it('row 13b: the old values with another stamp are changed', () => {
    expect(answer({ name: 'Car' }, read({}, later))).toEqual(refused('changed'));
  });

  it('row 13b, moved: a new amount is changed, never written over the old one put back', () => {
    const first = read({}, { waiting: [] });
    const moved = read({ sortOrder: 7 }, { waiting: [], ...later });
    expect(answer({ principal: m(120000) }, moved, { first })).toEqual(refused('changed'));
  });

  it('row 13b, moved: a new start date is changed', () => {
    const startOn = day('2027-01-05');
    const moved = read({ sortOrder: 7 }, later);
    expect(answer({}, moved, { startOn })).toEqual(refused('changed'));
  });

  it('row 13b, moved: another side or Account is changed', () => {
    const moved = read({ sortOrder: 7 }, later);
    expect(answer({ accountId: other.id }, moved)).toEqual(refused('changed'));
  });

  it('row 15: archived meanwhile', () => {
    expect(answer({ name: 'Car' }, read({ isArchived: true }, later))).toEqual(refused('changed'));
  });

  it.each<[string, Partial<Loan>]>([
    [
      'row 16: currency',
      { currency: EUR, startMode: 'none', accountId: null, countedCategoryId: 'c' as never },
    ],
    ['row 18: side', { direction: 'borrowed' }],
    ['row 18: Account', { accountId: other.id }],
  ])('%s, once a payment came in', (_, over) => {
    expect(answer(over, paid(25000))).toEqual(refused('start-locked'));
  });

  it('row 19: first due date, row 20: count, row 21: amount, once a payment came in', () => {
    expect(answer({ firstDueDate: day('2027-02-20') }, paid(25000))).toEqual(
      invalid('first-due-locked'),
    );
    expect(answer({ installmentCount: 1 }, paid(25000))).toEqual(invalid('count-below-done'));
    expect(answer({ principal: m(60000) }, paid(70000))).toEqual(invalid('amount-below-settled'));
  });
});

describe('checkLoanEdit on the first plan', () => {
  it('row 24: a stale form is refused with its reason', () => {
    const check = (over: Partial<Loan>) => checkLoanEdit(wishOf(over), paid(25000), lists);
    expect(check({ direction: 'borrowed' })).toEqual({
      ok: false,
      error: { reason: 'start-locked' },
    });
    expect(check({ installmentCount: 1 })).toEqual({
      ok: false,
      error: { reason: 'invalid', problems: ['count-below-done'] },
    });
  });

  it('renames a Loan in an archived Book, on a closed Account', () => {
    const closed = {
      accounts: [{ ...acc, isClosed: true }],
      books: [{ ...home, isArchived: true }],
    };
    expect(checkLoanEdit(wishOf({ name: 'Car' }), paid(25000), closed).ok).toBe(true);
  });

  it('row 27: a new name alone passes, and stores the first amount that waits', () => {
    const result = checkLoanEdit(wishOf({ name: 'Car' }), paid(25000), lists);
    expect(result).toMatchObject({ ok: true, value: { name: 'Car', monthlyPayment: 25000 } });
  });
});

describe('checkLoanEdit with interest (stories 41, 42)', () => {
  /** 10,000.00 over 12 at 880.00, with 12 waiting. */
  const saved: Partial<Loan> = {
    principal: m(1000000),
    installmentCount: 12,
    interestCategoryId: 'interest' as CategoryId,
    installmentPaymentAmount: m(88000),
  };
  const twelve = Array.from({ length: 12 }, (_, i) => ({
    id: `w${String(i)}` as EntryId,
    dueOn: day(`2027-${String(i + 1).padStart(2, '0')}-10`),
    amount: m(88000),
    interest: m(i === 11 ? 4663 : 4667),
  }));
  const now = read(saved, { waiting: twelve });
  const check = (over: Partial<Loan>, on = now) =>
    checkLoanEdit(wishOf({ ...saved, ...over }), on, lists);
  const problem = (name: string) => ({ ok: false, error: { reason: 'invalid', problems: [name] } });
  const withSums = (on: LoanEditRead, sums: Partial<LoanEditRead['sums']>): LoanEditRead => ({
    ...on,
    sums: { ...on.sums, ...sums },
  });

  it('refuses 833.36 and saves 833.37 when only that amount changed', () => {
    expect(check({ installmentPaymentAmount: m(83336) })).toEqual(problem('payment-below-share'));
    expect(check({ installmentPaymentAmount: m(83337) }).ok).toBe(true);
  });

  it('takes a new name though the saved amount is below the share', () => {
    const uneven = { ...saved, installmentPaymentAmount: m(50000) };
    const on = read(uneven, { waiting: twelve });
    expect(check({ ...uneven, name: 'Car' }, on).ok).toBe(true);
  });

  it('refuses to clear the Category while a posted payment has interest', () => {
    const posted = withSums(now, { interestPaid: 4667, hasInterest: true });
    const cleared = { interestCategoryId: null, installmentPaymentAmount: null };
    expect(check(cleared, posted)).toEqual(problem('interest-category-in-use'));
  });

  it('refuses to clear it alone while waiting payments have interest', () => {
    const bare = { ...saved, installmentPaymentAmount: null };
    const waits = withSums(read(bare, { waiting: twelve }), { hasInterest: true });
    expect(check({ ...bare, interestCategoryId: null }, waits)).toEqual(
      problem('interest-category-in-use'),
    );
  });
});

describe('the stored payment of an Account Loan with Installments (story 36)', () => {
  it.each([
    ['account', 'installments', true],
    ['account', 'flexible', false],
    ['none', 'installments', false],
    ['none', 'flexible', false],
  ] as const)('startMode %s, %s: kept is %s', (startMode, planKind, kept) => {
    expect(keepsStoredPayment({ startMode, planKind })).toBe(kept);
  });

  const flexible: Partial<Loan> = {
    planKind: 'flexible',
    installmentCount: null,
    intervalCount: null,
    intervalUnit: null,
    firstDueDate: null,
  };
  const stored = (saved: Partial<Loan>, wish: Partial<Loan>) => {
    const result = checkLoanEdit(wishOf(wish), read(saved), lists);
    if (!result.ok) throw new Error(result.error.reason);
    return [result.value.monthlyPayment, result.value.monthlyPaymentIsManual];
  };

  it.each([false, true])('keeps both values through a changed plan (manual: %s)', (manual) => {
    const saved = { monthlyPayment: m(25000), monthlyPaymentIsManual: manual };
    const changed = {
      installmentCount: 2,
      monthlyPayment: m(12345),
      monthlyPaymentIsManual: !manual,
    };
    expect(stored(saved, changed)).toEqual([25000, manual]);
  });

  it('stores no payment once it is turned Flexible', () => {
    expect(stored({}, flexible)[0]).toBeNull();
  });

  it('takes both from a saved No-account Loan that now has an Account', () => {
    const saved = { ...noAccount, monthlyPayment: m(20000), monthlyPaymentIsManual: true };
    const wish = { monthlyPayment: m(12345), monthlyPaymentIsManual: false };
    expect(stored(saved, wish)).toEqual([20000, true]);
  });

  it('takes both from a saved Flexible Loan that now has Installments', () => {
    const saved = { ...flexible, monthlyPayment: null, monthlyPaymentIsManual: false };
    const wish = { monthlyPayment: m(12345), monthlyPaymentIsManual: true };
    expect(stored(saved, wish)).toEqual([null, false]);
  });
});
