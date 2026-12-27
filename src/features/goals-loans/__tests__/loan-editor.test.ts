import {
  buildCurrencyRegistry,
  type CivilDate,
  type CurrencyCode,
  type CurrencyInfo,
  type Loan,
  type LoanId,
  type TouchedField,
  type AccountId,
  type BookId,
  type CategoryId,
  DEFAULT_FORMATTING_SETTINGS,
} from '@/domain';
import { describe, expect, it } from 'vitest';

import { account, book } from './loan-fixtures';

import { shownForm } from '../model/installment-form';
import { buildLoan, loanFormErrors, loanLocks, slotOf } from '../model/loan-editor';
import { formFromLoan, isLoanFormDirty, newLoanForm, suggestionPills } from '../model/loan-form';
import { AMOUNT_BELOW_SETTLED_TEXT, paymentLabel } from '../model/loan-messages';

const reg = buildCurrencyRegistry([]);
if (!reg.ok) throw new Error(reg.error);
const found = reg.value.find('USD' as CurrencyCode);
if (!found.ok) throw new Error(found.error);
const USD: CurrencyInfo = found.value;
const marks = { decimal: '.', thousands: ',' };
const TODAY = '2026-12-12' as CivilDate;
const ID = 'l1' as LoanId;
const BOOK = 'home' as BookId;
const base = newLoanForm({ currency: USD.code, bookId: BOOK, today: TODAY });
const ctx = {
  stored: null,
  newId: ID,
  info: USD,
  marks,
  settings: DEFAULT_FORMATTING_SETTINGS,
  accounts: [account('a1', 'Main')],
  books: [book()],
};
const none = new Set<TouchedField>();

describe('buildLoan', () => {
  it('a new Flexible Loan from an account stores no plan fields', () => {
    const form = { ...base, name: ' Sam ', amountText: '1200', accountId: 'a1' as AccountId };
    const built = buildLoan(form, ctx);
    expect(built.problems).toEqual([]);
    expect(built.loan).toMatchObject({
      name: 'Sam',
      principal: 120000,
      accountId: 'a1',
      installmentCount: null,
      monthlyPayment: null,
      firstDueDate: null,
    });
    expect(built.startOn).toBe(TODAY);
  });

  it('needs an account when the money came from one, and a Category when it did not', () => {
    const form = { ...base, name: 'x', amountText: '5' };
    expect(buildLoan(form, ctx).problems).toContain('account-required');
    const noneMode = buildLoan({ ...form, startMode: 'none' as const }, ctx);
    expect(noneMode.problems).toContain('category-required');
    expect(noneMode.problems).not.toContain('account-required');
  });

  it('keeps the account only in account mode and the Category only in none mode', () => {
    const form = {
      ...base,
      name: 'x',
      amountText: '5',
      startMode: 'none' as const,
      accountId: 'a1' as AccountId,
      countedCategoryId: 'c1' as CategoryId,
    };
    expect(buildLoan(form, ctx).loan).toMatchObject({ accountId: null, countedCategoryId: 'c1' });
    const fromAccount = buildLoan({ ...form, startMode: 'account' }, ctx).loan;
    expect(fromAccount).toMatchObject({ accountId: 'a1', countedCategoryId: null });
  });

  it('a saved Loan keeps its account after that account is closed; a new Loan cannot pick it', () => {
    const closed = { ...account('a1', 'Main'), isClosed: true };
    const form = { ...base, name: 'Sam', amountText: '50', accountId: 'a1' as AccountId };
    const withClosed = { ...ctx, accounts: [closed] };
    expect(buildLoan(form, withClosed).problems).toContain('account-closed');
    const stored = buildLoan(form, ctx).loan;
    if (stored === null) throw new Error('no loan');
    expect(buildLoan(form, { ...withClosed, stored }).problems).toEqual([]);
  });
});

describe('loanFormErrors', () => {
  it('name and amount wait for touch; term and date show at once', () => {
    const problems = ['name-required', 'amount-not-positive', 'term-invalid'] as const;
    const early = loanFormErrors(problems, none, base, null);
    expect(early.name).toBeUndefined();
    expect(early.term).toBe('Enter 1 or more months');
    const late = loanFormErrors(problems, new Set<TouchedField>(['name', 'amount']), base, null);
    expect(late.name).toBe('Enter a loan name');
    expect(late.amount).toBe('Enter an amount above zero');
  });

  it('the amount text under payments names what was settled', () => {
    const errors = loanFormErrors(['amount-below-settled'], none, base, AMOUNT_BELOW_SETTLED_TEXT);
    expect(errors.amount).toBe('Enter at least what was already paid or forgiven');
  });

  it('the count error waits until typed or Save was blocked', () => {
    const p = ['installment-count-required'] as const;
    expect(loanFormErrors(p, none, base, null).count).toBeUndefined();
    expect(loanFormErrors(p, new Set<TouchedField>(['amount']), base, null).count).toBe(
      'Enter the number of payments',
    );
  });

  it('shows the target-before-start text', () => {
    expect(loanFormErrors(['target-before-start'], none, base, null).date).toBe(
      'The target date is before the start date',
    );
  });
});

describe('generic problem slots', () => {
  it('routes each code to the field it names, including codes added later', () => {
    expect(slotOf('account-required')).toBe('account');
    expect(slotOf('installment-count-required')).toBe('count');
    expect(slotOf('category-required')).toBe('category');
    expect(slotOf('book-archived')).toBe('book');
    expect(slotOf('target-before-start')).toBe('date');
    expect(slotOf('amount-below-settled')).toBe('amount');
    expect(slotOf('something-else')).toBe('form');
  });

  it('shows a new problem under its field without a list of codes', () => {
    const errors = loanFormErrors(['book-missing', 'account-not-in-currency'], none, base, null);
    expect(errors.book).toBe('Choose a book');
    expect(errors.account).toBe('Choose an account');
    expect(loanFormErrors(['unknown-thing'], none, base, null)).toEqual({});
  });
});

describe('locks, labels and helpers', () => {
  const stored = { startMode: 'account' } as Loan;
  it('a saved Loan with payments locks the start mode; an account Loan locks the amount', () => {
    expect(loanLocks(stored, true)).toEqual({ start: true, amount: true, firstDue: false });
    expect(loanLocks(stored, false)).toEqual({ start: false, amount: true, firstDue: false });
    expect(loanLocks({ startMode: 'none' } as Loan, true)).toEqual({
      start: true,
      amount: false,
      firstDue: false,
    });
    expect(loanLocks(null, false)).toEqual({ start: false, amount: false, firstDue: false });
  });

  it('payment label follows direction and monthly wording', () => {
    expect(paymentLabel('borrowed', true)).toBe('Monthly payment');
    expect(paymentLabel('borrowed', false)).toBe('Payment each time');
    expect(paymentLabel('lent', true)).toBe('Expected monthly payment');
    expect(paymentLabel('lent', false)).toBe('Expected payment each time');
  });

  it('a Term over a longer interval rounds the count up', () => {
    const form = { ...base, planKind: 'installments' as const, termChoice: 12, everyText: '5' };
    expect(shownForm(form, 0, USD, marks).countText).toBe('3');
  });

  it('suggestions hide the typed value and cap at six', () => {
    expect(suggestionPills(['Sam', 'Samir', 'Bank'], 'sam')).toEqual(['Samir']);
    expect(suggestionPills(['a1', 'a2', 'a3', 'a4', 'a5', 'a6', 'a7'], '')).toHaveLength(6);
  });

  it('formFromLoan round-trips through buildLoan and dirtiness compares fields', () => {
    const form = { ...base, name: 'Sam', amountText: '50', accountId: 'a1' as AccountId };
    const loan = buildLoan(form, ctx).loan;
    if (loan === null) throw new Error('no loan');
    const back = formFromLoan(loan, TODAY, USD, marks);
    expect(back).toMatchObject({ name: 'Sam', amountText: '50.00', accountId: 'a1' });
    expect(isLoanFormDirty(back, back)).toBe(false);
    expect(isLoanFormDirty({ ...back, name: 'Z' }, back)).toBe(true);
  });
});
