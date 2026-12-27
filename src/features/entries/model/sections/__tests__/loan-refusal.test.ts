// @vitest-environment node
import { PAYMENT_NOT_RECORDED_TEXT } from '@/domain/loans/loan-pay-text';
import { describe, expect, it } from 'vitest';

import { GENERAL_PROBLEM_TEXT } from '../../entry-messages';
import { loanWriteRefusalText } from '../loan-refusal';

const CHANGE = 'Your change to this payment was not saved.';

describe('loanWriteRefusalText', () => {
  it.each([
    ['not-recorded', PAYMENT_NOT_RECORDED_TEXT, CHANGE],
    [
      'above-remaining',
      GENERAL_PROBLEM_TEXT,
      `${CHANGE} It is more than what is left on this loan.`,
    ],
  ])('says another text for a change than for a new Entry: %s', (reason, ofNew, ofChange) => {
    expect(loanWriteRefusalText({ reason, ofChange: false })).toBe(ofNew);
    expect(loanWriteRefusalText({ reason, ofChange: true })).toBe(ofChange);
  });

  it('leaves the errors of the storage to others', () => {
    expect(loanWriteRefusalText({ kind: 'refused', reason: 'gone', ofChange: true })).toBeNull();
    expect(loanWriteRefusalText(new Error('disk full'))).toBeNull();
  });
});
