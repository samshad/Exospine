import { testAccount, testLoan } from '@/db/testing';
import {
  type CivilDate,
  type CurrencyCode,
  currencyInfoFor,
  DEFAULT_FORMATTING_SETTINGS,
  type MinorUnits,
} from '@/domain';
import { refusalText } from '@/domain/loans/loan-pay-text';
import { describe, expect, it } from 'vitest';

import { loanActionWords } from '../model/loan-action-text';
import { loanActionView, newLoanActionForm } from '../model/loan-payment-form';

const pay = loanActionWords('pay', 'lent');
const more = loanActionWords('more', 'lent');

describe('refusalText', () => {
  it('names the settled Loan', () => {
    expect(refusalText(pay, 'settled', null)).toBe('This loan is already settled.');
  });
  it('says that an even set was left as it is', () => {
    expect(refusalText(pay, 'already-respread', null)).toBe(
      'The installments are already spread evenly. Nothing was changed.',
    );
  });
  it('says how much is left for an amount above Remaining', () => {
    expect(refusalText(pay, 'above-remaining', '$5.00')).toBe('Only $5.00 left');
  });
  it('falls back to the failure text when the amount left is unknown', () => {
    expect(refusalText(pay, 'above-remaining', null)).toBe(pay.failed);
  });
  it('explains a future paid date', () => {
    expect(refusalText(pay, 'future-date', null)).toBe("The paid date can't be in the future.");
  });
  it('says the Loan could not load when it is gone', () => {
    expect(refusalText(pay, 'gone', null)).toBe('Could not load this loan.');
  });
  it('asks for another Account when the chosen one cannot be used', () => {
    expect(refusalText(pay, 'account', null)).toBe('Choose an account');
    expect(refusalText(more, 'account', null)).toBe('Choose an account');
  });
  it.each(['archived', 'amount', 'too-large', 'category-required', 'not-flexible'] as const)(
    'maps %s to the failure text of the mode',
    (reason) => {
      expect(refusalText(pay, reason, null)).toBe(
        "Couldn't record the payment. Nothing was changed.",
      );
      expect(refusalText(more, reason, null)).toBe("Couldn't record it. Nothing was changed.");
    },
  );
});

describe('loanActionWords', () => {
  it('words a Borrowed payment as Pay loan from an Account', () => {
    expect(loanActionWords('pay', 'borrowed')).toMatchObject({
      title: 'Pay loan',
      submit: 'Pay',
      accountLabel: 'Pay from',
    });
  });
  it('words more as Borrow more into an Account', () => {
    expect(loanActionWords('more', 'borrowed')).toMatchObject({
      title: 'Borrow more',
      accountLabel: 'Put into',
      saved: 'Borrowed more recorded',
    });
  });
});

/** The view of a yen Account Loan of 100000 with `amount` and `interest` typed, comma as decimal mark. */
function yenView(mode: 'pay' | 'more', amountText: string, interestText: string) {
  const currency = 'JPY' as CurrencyCode;
  const loan = testLoan({
    currency,
    startMode: 'account',
    accountId: 'acc-yen' as never,
    principal: 100000 as MinorUnits,
  });
  const accounts = [testAccount({ id: 'acc-yen' as never, currency })];
  const today = '2026-12-12' as CivilDate;
  const form = { ...newLoanActionForm(loan, accounts, today, interestText), amountText };
  return loanActionView(
    form,
    {
      mode,
      loan,
      started: 100000,
      remaining: 100000,
      accounts,
      categories: [],
      info: currencyInfoFor(currency),
      marks: { decimal: ',', thousands: '.' },
      settings: {
        ...DEFAULT_FORMATTING_SETTINGS,
        customNumberFormat: true,
        decimalSeparator: ',',
        thousandsSeparator: '.',
      },
      today,
      startDate: null,
    },
    loanActionWords(mode, 'lent'),
    false,
  );
}

describe('the interest of a payment in the view (#811)', () => {
  it('reads yen without decimals, with a comma as decimal mark', () => {
    expect(yenView('pay', '8800', '1.000').interest).toMatchObject({ shown: true, interest: 1000 });
    expect(yenView('pay', '8800', '10,5').interest).toMatchObject({
      interest: null,
      blocked: true,
    });
  });

  it('has no interest when lending or borrowing more', () => {
    expect(yenView('more', '8800', '1000').interest).toBeNull();
  });
});
