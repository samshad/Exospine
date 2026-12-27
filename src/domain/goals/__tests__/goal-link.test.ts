import { describe, expect, it } from 'vitest';

import { type CurrencyCode, goalLinkFits } from '../..';

const CAD = 'CAD' as CurrencyCode;
const USD = 'USD' as CurrencyCode;

describe('goalLinkFits', () => {
  it('fits a standard Entry or a Transfer in the Goal currency', () => {
    expect(goalLinkFits('standard', CAD, { currency: CAD })).toBe(true);
    expect(goalLinkFits('transfer', CAD, { currency: CAD })).toBe(true);
  });

  it('does not fit another currency', () => {
    expect(goalLinkFits('standard', USD, { currency: CAD })).toBe(false);
  });

  it('does not fit a Loan row', () => {
    expect(goalLinkFits('loan-payment', CAD, { currency: CAD })).toBe(false);
    expect(goalLinkFits('loan-principal', CAD, { currency: CAD })).toBe(false);
  });
});
