import {
  buildCurrencyRegistry,
  type AccountId,
  type BookId,
  type CategoryId,
  type CivilDate,
  type CurrencyCode,
  type CurrencyInfo,
  type EntryId,
  DEFAULT_FORMATTING_SETTINGS,
  type Loan,
  type LoanId,
  type LoanSums,
  type MinorUnits,
  planLoanEdit,
  type TouchedField,
} from '@/domain';
import { describe, expect, it } from 'vitest';

import { buildLoan, loanFormErrors, loanLocks, slotOf } from '../model/loan-editor';
import { formFromLoan, newLoanForm } from '../model/loan-form';
import { account, book } from './loan-fixtures';

const reg = buildCurrencyRegistry([]);
if (!reg.ok) throw new Error(reg.error);
const found = reg.value.find('USD' as CurrencyCode);
if (!found.ok) throw new Error(found.error);
const USD: CurrencyInfo = found.value;
const marks = { decimal: '.', thousands: ',' };
const ID = 'l1' as LoanId;
const START = '2026-10-12' as CivilDate;

const saved = (over: Partial<Loan>): Loan => ({
  id: ID,
  name: 'Bike',
  direction: 'borrowed',
  principal: 120000 as MinorUnits,
  currency: USD.code,
  bookId: 'home' as BookId,
  startMode: 'account',
  accountId: 'a1' as AccountId,
  planKind: 'flexible',
  installmentCount: null,
  intervalCount: null,
  intervalUnit: null,
  firstDueDate: null,
  monthlyPayment: null,
  monthlyPaymentIsManual: false,
  countedCategoryId: null,
  interestCategoryId: null,
  installmentPaymentAmount: null,
  source: null,
  product: null,
  note: null,
  targetDate: null,
  colour: null,
  icon: null,
  emoji: null,
  archivedInstallmentCount: null,
  isPinned: true,
  isArchived: false,
  sortOrder: 0,
  ...over,
});
const sumsOf = (loan: Loan, paymentsMade: number, paid = 0): LoanSums => ({
  loan,
  started: loan.principal,
  paid,
  forgiven: 0,
  paymentsMade,
  otherRows: paymentsMade,
});
const ctxFor = (sums: LoanSums) => ({
  stored: sums.loan,
  newId: ID,
  info: USD,
  marks,
  settings: DEFAULT_FORMATTING_SETTINGS,
  accounts: [account('a1', 'Main')],
  books: [book()],
  sums,
});
const formOf = (sums: LoanSums) => formFromLoan(sums.loan, START, USD, marks);

describe('a save of something else (#794)', () => {
  it('keeps the interest Category and the amount paid each time', () => {
    const loan = saved({
      // A Flexible Loan can store no amount paid each time (plan 3.4), so this one has a plan.
      planKind: 'installments',
      installmentCount: 6,
      intervalCount: 1,
      intervalUnit: 'monthly',
      firstDueDate: '2026-11-12' as CivilDate,
      interestCategoryId: 'c9' as CategoryId,
      installmentPaymentAmount: 25000 as MinorUnits,
    });
    const sums = sumsOf(loan, 0);
    const built = buildLoan({ ...formOf(sums), name: 'Car' }, ctxFor(sums));
    expect(built.loan).toMatchObject({
      name: 'Car',
      interestCategoryId: 'c9',
      installmentPaymentAmount: 25000,
    });
  });
});

// The old payment field is a No-account Loan's: an Account Loan has "You pay each time".
const NO_ACCOUNT: Partial<Loan> = {
  startMode: 'none',
  accountId: null,
  countedCategoryId: 'c1' as CategoryId,
};

describe('editing a saved Loan: total payments, the stored plan and the preview', () => {
  const flexible = sumsOf(saved(NO_ACCOUNT), 2, 20000);

  it('Flexible with 2 payments switched to 5 installments previews the 3 still waiting', () => {
    const form = { ...formOf(flexible), planKind: 'installments' as const, countText: '5' };
    const built = buildLoan(form, ctxFor(flexible));
    expect(built.preview).toMatch(/^3 installments of /);
    expect(built.loan?.installmentCount).toBe(5);
    expect(built.loan?.monthlyPayment).toBe(33333);
    expect(built.problems).toEqual([]);
  });

  it('a count at or under the payments made is count-below-done', () => {
    const form = { ...formOf(flexible), planKind: 'installments' as const, countText: '2' };
    expect(buildLoan(form, ctxFor(flexible)).problems).toContain('count-below-done');
  });

  it('a saved plan with payments cannot move its first due date', () => {
    const plan = saved({
      planKind: 'installments',
      installmentCount: 4,
      intervalCount: 1,
      intervalUnit: 'monthly',
      firstDueDate: '2026-11-12' as CivilDate,
      monthlyPayment: 30000 as MinorUnits,
    });
    const sums = sumsOf(plan, 1, 30000);
    const moved = { ...formOf(sums), firstDueDate: '2026-11-20' as CivilDate };
    expect(buildLoan(moved, ctxFor(sums)).problems).toContain('first-due-locked');
    const none = sumsOf(plan, 0);
    expect(buildLoan(moved, ctxFor(none)).problems).not.toContain('first-due-locked');
  });
});

describe('the filled-in payment of a saved plan whose count was not changed (#690)', () => {
  const plan = saved({
    ...NO_ACCOUNT,
    planKind: 'installments',
    installmentCount: 4,
    intervalCount: 1,
    intervalUnit: 'monthly',
    firstDueDate: '2026-11-12' as CivilDate,
  });
  const rows = ['2027-01-12', '2027-02-12', '2027-03-12'].map((dueOn, i) => ({
    id: `w${String(i)}` as EntryId,
    dueOn: dueOn as CivilDate,
    amount: 30000 as MinorUnits,
    interest: null,
  }));

  it('is the share of the three that wait, not of the two the count leaves', () => {
    const sums = sumsOf(plan, 2, 30000);
    const form = { ...formOf(sums), amountText: '1230' };
    const built = buildLoan(form, { ...ctxFor(sums), waiting: rows });
    // 1,230.00 - 300.00 = 930.00 over 3.
    expect(built.preview).toMatch(/^3 installments of \$310\.00 USD/);
    expect(built.form.paymentText).toBe('310.00');
    expect(built.loan?.monthlyPayment).toBe(31000);
  });

  it('is all that is owed when every payment of the count was made', () => {
    const sums = sumsOf(plan, 4, 100000);
    const built = buildLoan({ ...formOf(sums), amountText: '1300' }, ctxFor(sums));
    expect(built.preview).toMatch(/^1 installment of \$300\.00 USD/);
    expect(built.form.paymentText).toBe('300.00');
  });
});

describe('editing with a lend-more row (P1) and the start lock (S2)', () => {
  // A Flexible Loan of 1,000 with 500 more lent and 300 collected.
  const more: LoanSums = {
    loan: saved(NO_ACCOUNT),
    started: 150000,
    paid: 30000,
    forgiven: 0,
    paymentsMade: 1,
    otherRows: 2,
  };
  const loan = saved({ ...NO_ACCOUNT, principal: 100000 as MinorUnits });
  const sums = { ...more, loan };

  it('switching it to 12 installments: the filled-in payment equals the preview and the saved plan', () => {
    const form = { ...formOf(sums), planKind: 'installments' as const, countText: '12' };
    const built = buildLoan(form, ctxFor(sums));
    // 1,200 left (1,500 - 300) over 11 still to pay after the 1 made: 109.09 and a last of 109.11.
    expect(built.form.paymentText).toBe('109.09');
    expect(built.preview).toMatch(/^11 installments of \$109\.09 USD/);
    expect(built.loan?.monthlyPayment).toBe(10909);
    if (built.loan === null) throw new Error('no loan built');
    const saveWaiting = planLoanEdit(sums, built.loan, [], null);
    expect(saveWaiting?.[0]?.amount).toBe(10909);
  });

  it('refuses an amount under what was already settled', () => {
    // 1,200 back, more than the 500 lent later covers.
    const back = { ...sums, paid: 120000 };
    const form = { ...formOf(back), amountText: '2' };
    expect(buildLoan(form, ctxFor(back)).problems).toContain('amount-below-settled');
  });

  it('locks the start once any row besides the first Principal exists', () => {
    expect(loanLocks(loan, false, true).start).toBe(true);
    expect(loanLocks(loan, true, false).start).toBe(true);
    expect(loanLocks(loan, false, false).start).toBe(false);
    expect(loanLocks(null, false, true).start).toBe(false);
  });
});

describe('the typed payment hint (S10, text 37)', () => {
  const form = {
    ...newLoanForm({ currency: USD.code, bookId: 'home' as BookId, today: START }),
    name: 'Bike',
    amountText: '1200',
    startMode: 'none' as const,
    countedCategoryId: 'c1' as CategoryId,
    planKind: 'installments' as const,
    countText: '12',
    paymentManual: true,
  };
  const ctx = { ...ctxFor(sumsOf(saved({}), 0)), stored: null, sums: null };

  it('says what each installment is when the typed value differs from the even share', () => {
    const built = buildLoan({ ...form, paymentText: '110' }, ctx);
    expect(built.paymentHint).toBe(
      'Each installment is $100.00 USD, set by the number of payments.',
    );
  });

  it('shows nothing when the typed value equals the share', () => {
    expect(buildLoan({ ...form, paymentText: '100' }, ctx).paymentHint).toBeNull();
  });

  it('shows nothing when no payment was typed', () => {
    expect(
      buildLoan({ ...form, paymentManual: false, paymentText: '' }, ctx).paymentHint,
    ).toBeNull();
  });
});

describe('count-below-done text and the first-due slot', () => {
  const touched = new Set<TouchedField>(['amount']);
  const form = { ...formFromLoan(saved({}), START, USD, marks), countText: '1' };

  it('shows text 33 under the count, plural and singular', () => {
    expect(loanFormErrors(['count-below-done'], touched, form, null, 3).count).toBe(
      'Enter more than the 3 payments already made.',
    );
    expect(loanFormErrors(['count-below-done'], touched, form, null, 1).count).toBe(
      'Enter more than the 1 payment already made.',
    );
  });

  it('puts first-due-locked in a field slot with no text', () => {
    expect(slotOf('first-due-locked')).toBe('firstDue');
    expect(loanFormErrors(['first-due-locked'], touched, form, null)).toEqual({});
  });

  it('locks First due date only on a saved Installments plan with payments', () => {
    const plan = saved({ planKind: 'installments' });
    expect(loanLocks(plan, true).firstDue).toBe(true);
    expect(loanLocks(plan, false).firstDue).toBe(false);
    expect(loanLocks(saved({}), true).firstDue).toBe(false);
    expect(loanLocks(null, false).firstDue).toBe(false);
  });
});

describe('a saved plan of an Account Loan that is uneven (#744 story 42)', () => {
  const loan = saved({
    principal: 1000000 as MinorUnits,
    planKind: 'installments',
    installmentCount: 4,
    intervalCount: 1,
    intervalUnit: 'monthly',
    firstDueDate: '2026-11-12' as CivilDate,
    interestCategoryId: 'c9' as CategoryId,
    // Under the share of 2,500.00, so a check of it would refuse the save.
    installmentPaymentAmount: 88000 as MinorUnits,
  });
  const waiting = ['2026-11-12', '2026-12-12', '2027-01-12', '2027-02-12'].map((dueOn, i) => ({
    id: `w${String(i)}` as EntryId,
    dueOn: dueOn as CivilDate,
    amount: (i === 3 ? 91337 : 88000) as MinorUnits,
    interest: 100 as MinorUnits,
  }));

  it('saves a new name without the check', () => {
    const sums = sumsOf(loan, 0);
    const built = buildLoan({ ...formOf(sums), name: 'Car' }, { ...ctxFor(sums), waiting });
    expect(built.problems).toEqual([]);
    expect(built.loan).toMatchObject({ name: 'Car', installmentPaymentAmount: 88000 });
  });
});
