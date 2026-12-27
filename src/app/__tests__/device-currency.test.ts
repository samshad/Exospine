import { describe, expect, it } from 'vitest';

import { guessDeviceCurrency } from '../pages/main-currency/device-currency';

describe('guessDeviceCurrency', () => {
  it('uses the region of the first language that has one', () => {
    expect(guessDeviceCurrency(['en', 'en-CA'])).toBe('CAD');
    expect(guessDeviceCurrency(['bn-BD'])).toBe('BDT');
  });

  it('guesses nothing from a language without a region', () => {
    expect(guessDeviceCurrency(['en', 'fr'])).toBeUndefined();
    expect(guessDeviceCurrency([])).toBeUndefined();
  });

  it('ignores malformed tags', () => {
    expect(guessDeviceCurrency(['not a tag!!', 'en-GB'])).toBe('GBP');
  });
});
