import {
  type AccountId,
  type CategoryId,
  type CurrencyCode,
  DEFAULT_FORMATTING_SETTINGS,
} from '@/domain';
import { describe, expect, it } from 'vitest';

import { newLoanContext } from './loan-editor-fixtures';
import { account, BOOK, FORMATTING, TODAY, usd } from './loan-fixtures';

import { buildLoan } from '../model/loan-editor';
import { type LoanForm, newLoanForm } from '../model/loan-form';
import { payEachOf } from '../model/loan-pay-each';

const info = (code: string) => FORMATTING.findCurrency(code as CurrencyCode);

const form = (over: Partial<LoanForm>): LoanForm => ({
  ...newLoanForm({ currency: usd, bookId: BOOK, today: TODAY }),
  name: 'Car',
  direction: 'borrowed',
  accountId: 'a1' as AccountId,
  interestCategoryId: 'c9' as CategoryId,
  planKind: 'installments',
  countText: '12',
  amountText: '10000',
  ...over,
});

const ctx = { ...newLoanContext, accounts: [account('a1', 'Main')] };
const commas = {
  ...ctx,
  marks: { decimal: ',', thousands: '.' },
  settings: {
    ...DEFAULT_FORMATTING_SETTINGS,
    customNumberFormat: true,
    decimalSeparator: ',',
    thousandsSeparator: '.',
  },
};

describe('"You pay each time" under the largest share (#744 story 41)', () => {
  it('names $833.37 for $833.36 on $10,000.00 over 12, and has no preview', () => {
    const built = buildLoan(form({ payEachText: '833.36' }), ctx);
    expect(built.problems).toContain('payment-below-share');
    expect(built.payEachText).toBe(
      'Each payment must be at least $833.37 USD to pay back the loan.',
    );
    expect(built.preview).toBeNull();
  });

  it('takes $833.37', () => {
    const built = buildLoan(form({ payEachText: '833.37' }), ctx);
    expect(built.problems).toEqual([]);
    expect(built.payEachText).toBeNull();
    expect(built.preview).not.toBeNull();
  });

  it('names $66.67 for $200.00 over 3', () => {
    const built = buildLoan(form({ amountText: '200', countText: '3', payEachText: '50' }), ctx);
    expect(built.payEachText).toBe(
      'Each payment must be at least $66.67 USD to pay back the loan.',
    );
  });

  it('names whole yen', () => {
    const yen = 'JPY' as CurrencyCode;
    const built = buildLoan(form({ currency: yen, amountText: '100000', payEachText: '8336' }), {
      ...ctx,
      info: info('JPY'),
      accounts: [account('a1', 'Main', 'JPY')],
    });
    expect(built.payEachText).toBe(
      'Each payment must be at least ¥8,337 JPY to pay back the loan.',
    );
  });

  it('reads and writes a comma as the decimal mark', () => {
    const built = buildLoan(form({ payEachText: '833,36' }), commas);
    expect(built.payEachText).toBe(
      'Each payment must be at least $833,37 USD to pay back the loan.',
    );
  });

  it('is nothing for an empty field, and a refusal for 0 or no amount', () => {
    const read = (payEachText: string) => payEachOf({ payEachText }, info('USD'), FORMATTING.marks);
    expect(read('')).toBeNull();
    expect(read('880')).toBe(88000);
    expect(read('0')).toBe('payment-invalid');
    expect(read('abc')).toBe('payment-invalid');
  });
});

describe('the text of a missing interest Category (#744 stories 24, 40)', () => {
  it('is "Choose a category" on a new Loan', () => {
    const built = buildLoan(form({ payEachText: '880', interestCategoryId: null }), ctx);
    expect(built.problems).toContain('interest-category-required');
    expect(built.interestCategoryText).toBe('Choose a category');
  });
});
