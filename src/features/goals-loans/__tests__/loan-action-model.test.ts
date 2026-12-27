import { refusalText } from '@/domain/loans/loan-pay-text';
import { describe, expect, it } from 'vitest';

import { loanActionWords } from '../model/loan-action-text';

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
