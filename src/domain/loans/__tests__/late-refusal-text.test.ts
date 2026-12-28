// @vitest-environment node
import { describe, expect, it } from 'vitest';

import {
  lateChangeRefusalText,
  lateRefusalText,
  moreNotRecordedText,
  PAYMENT_NOT_RECORDED_TEXT,
  refusalText,
} from '../loan-pay-text';

describe('moreNotRecordedText', () => {
  it.each(['lent', 'borrowed'] as const)('names the money that was %s', (direction) => {
    expect(moreNotRecordedText(direction)).toBe(
      `The money you ${direction} was not recorded. Look at this loan before you record it again.`,
    );
  });
});

describe('refusalText', () => {
  it('asks for a Category when the interest has none', () => {
    const words = { failed: "Couldn't record the payment. Nothing was changed." };
    expect(refusalText(words, 'interest-category-required', null)).toBe('Choose a category');
  });
});

describe('lateRefusalText', () => {
  it('is true for an account that is closed, deleted or in another currency', () => {
    expect(lateRefusalText('account')).toBe(
      "This payment was not recorded. Its account can't be used.",
    );
  });

  it('says that a payment is more than what is left on the Loan', () => {
    expect(lateRefusalText('above-remaining')).toBe(
      'This payment was not recorded. It is more than what is left on this loan.',
    );
  });

  it('says only that it was not recorded when no text gives the reason', () => {
    expect(lateRefusalText('gone')).toBe('This payment was not recorded.');
  });

  it('asks to look first once "couldn\'t check" was said', () => {
    expect(PAYMENT_NOT_RECORDED_TEXT).toBe(
      'This payment was not recorded. Look at your payments before you record it again.',
    );
  });
});

describe('lateChangeRefusalText', () => {
  it.each([
    ['above-remaining', ' It is more than what is left on this loan.'],
    ['account', " Its account can't be used."],
    ['before-start', " Pick a date on or after the loan's start date."],
    ['gone', ''],
    ['not-recorded', ''],
  ] as const)('says that the change was not saved, then why, if it knows: %s', (reason, why) => {
    expect(lateChangeRefusalText(reason)).toBe(`Your change to this payment was not saved.${why}`);
  });
});
