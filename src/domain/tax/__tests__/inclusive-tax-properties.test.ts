import { describe, expect, it } from 'vitest';

import { forAll, type Random } from '../../../test/property';
import { MAX_MINOR_UNITS, type MinorUnits } from '../../money/money';
import { inclusiveTax, preTaxAmount } from '../inclusive-tax';
import { MAX_TAX_RATE, type TaxRate } from '../tax-rate';

const amountOf = (r: Random) =>
  r.pick([0, 1, MAX_MINOR_UNITS, r.int(0, 1000), r.int(0, MAX_MINOR_UNITS)]) as MinorUnits;

// 60% divides many small amounts into an exact half.
const rateOf = (r: Random) =>
  r.pick([0, MAX_TAX_RATE, 60_000, r.int(0, MAX_TAX_RATE), r.int(0, MAX_TAX_RATE)]) as TaxRate;

function preTaxOf(amount: MinorUnits, tax: MinorUnits): number {
  const preTax = preTaxAmount(amount, tax);
  if (!preTax.ok) throw new Error(`tax ${String(tax)} exceeds amount ${String(amount)}`);
  return preTax.value;
}

describe('inclusive tax, over random amounts and rates', () => {
  it('is the nearest share, half up, and adds up with the amount before tax', () => {
    forAll(101, 500, (r) => {
      const amount = amountOf(r);
      const rate = rateOf(r);
      const tax = inclusiveTax(amount, rate);
      const where = `amount ${String(amount)}, rate ${String(rate)}`;

      expect(tax >= 0 && tax <= amount, where).toBe(true);
      expect(preTaxOf(amount, tax) + tax, where).toBe(amount);
      const divisor = 100_000n + BigInt(rate);
      const twiceOff = 2n * (BigInt(tax) * divisor - BigInt(amount) * BigInt(rate));
      expect(twiceOff > -divisor && twiceOff <= divisor, where).toBe(true);
      if (amount === 0 || rate === 0) expect(tax, where).toBe(0);
    });
  });

  it('never falls when the amount grows, and neither does the amount before tax', () => {
    forAll(102, 500, (r) => {
      const [low, high] = [amountOf(r), amountOf(r)].sort((a, b) => a - b) as [
        MinorUnits,
        MinorUnits,
      ];
      const rate = rateOf(r);
      const [lowTax, highTax] = [inclusiveTax(low, rate), inclusiveTax(high, rate)];
      const where = `amounts ${String(low)} and ${String(high)}, rate ${String(rate)}`;

      expect(highTax, where).toBeGreaterThanOrEqual(lowTax);
      expect(preTaxOf(high, highTax), where).toBeGreaterThanOrEqual(preTaxOf(low, lowTax));
    });
  });
});
