import { describe, expect, it } from 'vitest';
import { checkTaxRateDelete, taxRateCantDeleteMessage, taxRateRangeText } from '../..';

describe('checkTaxRateDelete', () => {
  it('refuses a rate an Entry uses', () => {
    expect(checkTaxRateDelete({ entries: 1, deletedItems: 0 })).toEqual({
      ok: false,
      error: 'in-use',
    });
  });

  it('refuses a rate only a Recently Deleted item uses', () => {
    expect(checkTaxRateDelete({ entries: 0, deletedItems: 1 })).toEqual({
      ok: false,
      error: 'in-use',
    });
  });

  it('allows a rate nothing uses', () => {
    expect(checkTaxRateDelete({ entries: 0, deletedItems: 0 })).toEqual({ ok: true, value: true });
  });
});

describe('taxRateCantDeleteMessage', () => {
  it('counts entries and deleted items', () => {
    expect(taxRateCantDeleteMessage({ entries: 12, deletedItems: 1 })).toBe(
      '12 entries and 1 deleted item in Recently Deleted use it.',
    );
  });

  it('leaves out a zero count', () => {
    expect(taxRateCantDeleteMessage({ entries: 0, deletedItems: 1 })).toBe(
      '1 deleted item in Recently Deleted uses it.',
    );
  });

  it('is empty when nothing uses it', () => {
    expect(taxRateCantDeleteMessage({ entries: 0, deletedItems: 0 })).toBe('');
  });
});

describe('taxRateRangeText', () => {
  it('is the bad-rate text of the spec under a point mark', () => {
    expect(taxRateRangeText({ decimal: '.', thousands: ',' })).toBe(
      'Enter a tax rate from 0 to 99.99%.',
    );
  });

  it('writes the comma decimal mark of the person', () => {
    expect(taxRateRangeText({ decimal: ',', thousands: ' ' })).toBe(
      'Enter a tax rate from 0 to 99,99%.',
    );
  });
});
