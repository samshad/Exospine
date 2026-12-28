import {
  buildCurrencyRegistry,
  type AccountId,
  type BookId,
  type CategoryId,
  type CivilDate,
  type CurrencyCode,
  type CurrencyInfo,
  type LoanId,
  DEFAULT_FORMATTING_SETTINGS,
} from '@/domain';
import { describe, expect, it } from 'vitest';

import { account, book } from './loan-fixtures';

import { buildLoan } from '../model/loan-editor';
import { newLoanForm } from '../model/loan-form';

const reg = buildCurrencyRegistry([]);
if (!reg.ok) throw new Error(reg.error);
const found = reg.value.find('USD' as CurrencyCode);
if (!found.ok) throw new Error(found.error);
const USD: CurrencyInfo = found.value;
const marks = { decimal: '.', thousands: ',' };
const TODAY = '2026-12-12' as CivilDate;
const base = newLoanForm({ currency: USD.code, bookId: 'home' as BookId, today: TODAY });
const ctx = {
  stored: null,
  newId: 'l1' as LoanId,
  info: USD,
  marks,
  settings: DEFAULT_FORMATTING_SETTINGS,
  accounts: [account('a1', 'Main')],
  books: [book()],
};

describe('buildLoan plans and previews', () => {
  it('splits an Installments plan, shows the payment and the preview', () => {
    const form = {
      ...base,
      name: 'Bike',
      amountText: '1200.04',
      accountId: 'a1' as AccountId,
      planKind: 'installments' as const,
      termChoice: 12,
    };
    const built = buildLoan(form, ctx);
    expect(built.form.countText).toBe('12');
    expect(built.form.paymentText).toBe('100.00');
    expect(built.loan).toMatchObject({ installmentCount: 12, monthlyPaymentIsManual: false });
    expect(built.preview).toBe(
      '12 installments of $100.00 USD (last $100.04 USD), Jan 12, 2027 to Dec 12, 2027',
    );
  });

  it('the preview drops "(last ...)" for equal shares and the range for one installment', () => {
    const form = {
      ...base,
      name: 'Bike',
      accountId: 'a1' as AccountId,
      planKind: 'installments' as const,
    };
    const equal = buildLoan({ ...form, amountText: '1200', countText: '12' }, ctx);
    expect(equal.preview).toBe('12 installments of $100.00 USD, Jan 12, 2027 to Dec 12, 2027');
    const one = buildLoan({ ...form, amountText: '1200', countText: '1' }, ctx);
    expect(one.preview).toBe('1 installment of $1,200.00 USD, Jan 12, 2027');
  });

  it('a typed payment is manual and kept', () => {
    const form = {
      ...base,
      name: 'Bike',
      amountText: '1200',
      startMode: 'none' as const,
      countedCategoryId: 'c1' as CategoryId,
      planKind: 'installments' as const,
      countText: '12',
      paymentText: '90',
      paymentManual: true,
    };
    expect(buildLoan(form, ctx).loan).toMatchObject({
      monthlyPayment: 9000,
      monthlyPaymentIsManual: true,
    });
    const bad = buildLoan({ ...form, paymentText: '0' }, ctx);
    expect(bad.problems).toContain('payment-invalid');
  });

  it('flags a missing count, a bad interval and a bad custom term', () => {
    const form = {
      ...base,
      name: 'x',
      amountText: '5',
      accountId: 'a1' as AccountId,
      planKind: 'installments' as const,
      everyText: '0',
      termChoice: 'custom' as const,
      customTermText: '0',
    };
    const problems = buildLoan(form, ctx).problems;
    expect(problems).toEqual(
      expect.arrayContaining(['installment-count-required', 'every-invalid', 'term-invalid']),
    );
  });
});
