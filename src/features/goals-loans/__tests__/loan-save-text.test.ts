import { describe, expect, it } from 'vitest';

import { loanNotSavedText } from '../model/loan-save-text';

describe('why a Loan edit was not saved', () => {
  it('says that the tax is above the amount, in the words of the Entry form (#710)', () => {
    expect(loanNotSavedText('Equipment', { reason: 'tax-exceeds-amount' })).toBe(
      "Tax can't be more than the amount.",
    );
  });

  it('says that the Loan changed for the other refusals', () => {
    expect(loanNotSavedText('Equipment', { reason: 'changed' })).toBe(
      "Couldn't save Equipment. The loan changed meanwhile. Open it and make your change again.",
    );
  });
});
