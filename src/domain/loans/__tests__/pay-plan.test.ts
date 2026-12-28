import { describe, expect, it } from 'vitest';
import {
  installmentPaid,
  isLoanWriteRefusal,
  LOAN_SETTLED_TEXT,
  LOAN_WRITE_REFUSALS,
  planPayment,
  removingPaid,
  shiftLastInstallment,
  TOO_LARGE,
} from '../..';
import { account, EUR } from '../../__tests__/standard-entry-fixtures';
import { day, entryId, changesOf, loan, m, waiting } from './loan-fixtures';

const checking = account({ id: 'a1' as never });

const plan = [
  waiting('i1', '2026-03-01', 3000),
  waiting('i2', '2026-04-01', 3000),
  waiting('i3', '2026-05-01', 3000),
];
const pay = (over: Record<string, unknown> = {}) =>
  planPayment({
    loan: loan({ direction: 'borrowed', startMode: 'account', accountId: 'a1' as never }),
    remaining: 9000,
    amount: 3000,
    date: day('2026-02-01'),
    today: day('2026-02-01'),
    accountId: 'a1' as never,
    waiting: plan,
    ...over,
  });
const changes = (over: Record<string, unknown> = {}) => {
  const result = pay(over);
  if (!result.ok) throw new Error(result.error);
  return changesOf(result.value.changes);
};

describe('installmentPaid and removingPaid (#690)', () => {
  const unsorted = [
    waiting('mar', '2026-05-01', 3000),
    waiting('jan', '2026-03-01', 3000),
    waiting('jan-too', '2026-03-01', 3000),
  ];
  it('takes the named one while it waits, else the soonest, the first of equal dates', () => {
    expect(installmentPaid(unsorted, entryId('mar'))).toBe('mar');
    expect(installmentPaid(unsorted, entryId('gone'))).toBe('jan');
    expect(installmentPaid(unsorted)).toBe('jan');
    expect(installmentPaid([], entryId('mar'))).toBeNull();
  });
  it('adds the paid row once, and nothing when none is paid', () => {
    expect(removingPaid([], null)).toEqual([]);
    expect(removingPaid([], entryId('jan'))).toEqual([{ id: 'jan', amount: null }]);
  });
});

describe('planPayment (stories 82 to 84, 02 §4.8.7)', () => {
  it('refuses a settled Loan, with the settled text', () => {
    expect(pay({ remaining: 0 })).toEqual({ ok: false, error: 'settled' });
    expect(LOAN_SETTLED_TEXT).toBe('This loan is already settled.');
  });

  it('refuses an amount above Remaining, zero, a fraction and an archived Loan', () => {
    expect(pay({ amount: 9001 })).toEqual({ ok: false, error: 'above-remaining' });
    expect(pay({ amount: 0 })).toEqual({ ok: false, error: 'amount' });
    expect(pay({ amount: 1.5 })).toEqual({ ok: false, error: 'amount' });
    expect(pay({ loan: loan({ isArchived: true }) })).toEqual({ ok: false, error: 'archived' });
    expect(pay({ remaining: TOO_LARGE })).toEqual({ ok: false, error: 'too-large' });
  });

  it('refuses a paid date after today, and takes today', () => {
    expect(pay({ date: day('2026-02-02') })).toEqual({ ok: false, error: 'future-date' });
    expect(pay({ date: day('2026-01-31') }).ok).toBe(true);
  });

  it("refuses a paid date before the Loan's start, and takes the start day", () => {
    const early = { date: day('2026-01-10'), startDate: day('2026-01-15') };
    expect(pay(early)).toEqual({ ok: false, error: 'before-start' });
    expect(pay({ ...early, date: day('2026-01-15') }).ok).toBe(true);
    expect(pay({ date: day('2026-01-10') }).ok).toBe(true);
  });

  it('knows exactly the reasons a Loan write can refuse with', () => {
    for (const reason of Object.keys(LOAN_WRITE_REFUSALS))
      expect(isLoanWriteRefusal(reason)).toBe(true);
    expect(isLoanWriteRefusal('before-start')).toBe(true);
    expect(isLoanWriteRefusal('gone')).toBe(true);
    expect(isLoanWriteRefusal('toString')).toBe(false);
    expect(isLoanWriteRefusal(42)).toBe(false);
  });

  it('writes a payment on the Loan side with the Loan name, and no Category with an account', () => {
    const result = pay();
    if (!result.ok) throw new Error('refused');
    expect(result.value.row).toMatchObject({
      kind: 'loan-payment',
      direction: 'outflow',
      amount: 3000,
      title: 'Payment: Loan to Sam',
      accountId: 'a1',
      categoryId: null,
    });
  });

  it('a No-account Loan always counts its payments, whichever Account pays', () => {
    const counted = loan({ direction: 'borrowed', countedCategoryId: 'transport' as never });
    const cash = pay({ loan: counted, accountId: null });
    expect(cash.ok && cash.value.row.categoryId).toBe('transport');
    // Real case: an e-bike store loan counted under Transport, $100 paid from Checking.
    const fromChecking = pay({ loan: counted, amount: 10000, remaining: 120000 });
    expect(fromChecking.ok && fromChecking.value.row).toMatchObject({
      accountId: 'a1',
      categoryId: 'transport',
    });
    const none = loan({ direction: 'borrowed' });
    expect(pay({ loan: none, accountId: null })).toEqual({ ok: false, error: 'category-required' });
    expect(pay({ loan: none })).toEqual({ ok: false, error: 'category-required' });
  });

  it('an account Loan never counts its payments, a cash repayment included', () => {
    // Real case: $500 lent from Checking; the friend repays $50 cash, "Not from any account".
    const lent = loan({ startMode: 'account', accountId: 'a1' as never });
    const cash = pay({ loan: lent, remaining: 50000, amount: 5000, accountId: null });
    expect(cash.ok && cash.value.row).toMatchObject({ accountId: null, categoryId: null });
    const stale = loan({
      startMode: 'account',
      accountId: 'a1' as never,
      countedCategoryId: 'x' as never,
    });
    const staleCash = pay({ loan: stale, accountId: null });
    expect(staleCash.ok && staleCash.value.row.categoryId).toBeNull();
  });

  it('refuses a closed, unknown or other-currency Account, and allows cash', () => {
    const refused = { ok: false, error: 'account' };
    expect(pay({ accounts: [account({ id: 'a1' as never, isClosed: true })] })).toEqual(refused);
    expect(pay({ accounts: [] })).toEqual(refused);
    expect(pay({ accounts: [account({ id: 'a1' as never, currency: EUR })] })).toEqual(refused);
    expect(pay({ accounts: [checking] }).ok).toBe(true);
    expect(
      pay({
        accounts: [],
        accountId: null,
        loan: loan({ startMode: 'account', accountId: 'a1' as never }),
      }).ok,
    ).toBe(true);
  });

  it('trims the last waiting Installments when a plain payment is made', () => {
    expect(changes({ amount: 4000 })).toEqual(['i3:x', 'i2:2000']);
  });

  it('paying an Installment for more trims the others from the last', () => {
    expect(changes({ amount: 4000, paying: entryId('i1') })).toEqual(['i3:2000']);
  });

  it('paying an Installment for less adds the shortfall to the last other one', () => {
    expect(changes({ amount: 2000, paying: entryId('i1') })).toEqual(['i3:4000']);
  });

  it('leaves a shortfall owed when no other Installment waits', () => {
    expect(changes({ amount: 1000, paying: entryId('i3'), waiting: [plan[2]] })).toEqual([]);
  });

  it('paying the planned amount changes nothing else', () => {
    expect(changes({ amount: 3000, paying: entryId('i1') })).toEqual([]);
  });

  it('settling removes every waiting Installment', () => {
    const result = pay({ amount: 9000 });
    expect(result.ok && result.value.settles).toBe(true);
    expect(changes({ amount: 9000 })).toEqual(['i1:x', 'i2:x', 'i3:x']);
  });

  it('reports what is left', () => {
    const result = pay({ amount: 2500 });
    expect(result.ok && result.value.remainingAfter).toBe(6500);
  });
});

describe('shiftLastInstallment', () => {
  const by = (delta: number) => ({ delta, extra: 0, payEach: null });
  it('takes the last by due date, not by position', () => {
    const rows = [waiting('b', '2026-05-01', 100), waiting('a', '2026-03-01', 100)];
    expect(changesOf(shiftLastInstallment(rows, by(50)))).toEqual(['b:150']);
  });

  it('trims through several and keeps what is not reached', () => {
    expect(changesOf(shiftLastInstallment(plan, by(-3500)))).toEqual(['i3:x', 'i2:2500']);
    expect(changesOf(shiftLastInstallment(plan, by(-50000)))).toEqual(['i3:x', 'i2:x', 'i1:x']);
    expect(shiftLastInstallment([], by(-5))).toEqual([]);
    expect(m(0)).toBe(0);
  });
});

describe('planPayment with interest (#797, stories 46 to 53)', () => {
  const fees = {
    startMode: 'account' as const,
    accountId: 'a1' as never,
    interestCategoryId: 'fees' as never,
  };
  const own = loan({ direction: 'borrowed', ...fees });
  const bare = loan({ direction: 'borrowed', startMode: 'account', accountId: 'a1' as never });
  const none = loan({ direction: 'borrowed', countedCategoryId: 'transport' as never });

  it('writes the interest and its Category on the row', () => {
    const result = pay({ loan: own, interest: 500 });
    expect(result.ok && result.value.row).toMatchObject({
      amount: 3000,
      loanInterestAmount: 500,
      categoryId: 'fees',
    });
    expect(result.ok && result.value.remainingAfter).toBe(6500);
  });

  it('reads no interest, or zero, as none', () => {
    for (const over of [{}, { interest: 0, interestCategoryId: 'x' }]) {
      const result = pay({ loan: own, ...over });
      expect(result.ok && result.value.row).toMatchObject({
        loanInterestAmount: null,
        categoryId: null,
      });
    }
  });

  it('allows an interest-only payment on an open Loan (story 52)', () => {
    const result = pay({ loan: own, interest: 3000, paying: entryId('i1') });
    expect(result.ok && result.value.remainingAfter).toBe(9000);
    expect(result.ok && result.value.settles).toBe(false);
  });

  it('settles 320.00 with 880.00 that holds 560.00 of interest', () => {
    const last = { loan: own, remaining: 32000, amount: 88000 };
    const result = pay({ ...last, interest: 56000 });
    expect(result.ok && result.value).toMatchObject({ settles: true, remainingAfter: 0 });
    expect(pay({ ...last, interest: 55999 })).toEqual({ ok: false, error: 'above-remaining' });
  });

  it('refuses interest that is not whole, below zero, above the amount or on a No-account Loan', () => {
    const refused = { ok: false, error: 'interest' };
    expect(pay({ loan: own, interest: 1.5 })).toEqual(refused);
    expect(pay({ loan: own, interest: -1 })).toEqual(refused);
    expect(pay({ loan: own, interest: 3001 })).toEqual(refused);
    expect(pay({ loan: none, interest: 1 })).toEqual(refused);
  });

  it('refuses in order: the amount, then the interest, then the date', () => {
    const late = day('2026-02-02');
    expect(pay({ loan: own, amount: 0, interest: -1 })).toEqual({ ok: false, error: 'amount' });
    expect(pay({ loan: own, interest: -1, date: late })).toEqual({ ok: false, error: 'interest' });
  });

  it('refuses interest with no Category, after the Account', () => {
    const missing = { ok: false, error: 'interest-category-required' };
    expect(pay({ loan: bare, interest: 500 })).toEqual(missing);
    const account = { ok: false, error: 'account' };
    expect(pay({ loan: bare, interest: 500, accounts: [] })).toEqual(account);
    expect(isLoanWriteRefusal('interest')).toBe(true);
    expect(isLoanWriteRefusal('interest-category-required')).toBe(true);
  });

  it("takes the chosen Category, but the Loan's own wins over it", () => {
    const category = (of: typeof own) => {
      const result = pay({ loan: of, interest: 500, interestCategoryId: 'chosen' });
      return result.ok && result.value.row.categoryId;
    };
    expect(category(bare)).toBe('chosen');
    expect(category(own)).toBe('fees');
  });
});
