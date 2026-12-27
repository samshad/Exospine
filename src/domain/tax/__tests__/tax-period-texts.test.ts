import { describe, expect, it } from 'vitest';

import type { TotalAmount } from '../../money/total-amount';
import { netTaxText } from '../tax-period-texts';

const format = (amount: TotalAmount) => `$${String(amount)}`;

describe('the words of a net tax', () => {
  it('says "To pay" with the amount', () => {
    expect(netTaxText(300, format)).toBe('To pay $300');
  });

  it('says "To get back" with the amount and no minus', () => {
    expect(netTaxText(-300, format)).toBe('To get back $300');
  });

  it('says "Nothing to pay" alone for zero', () => {
    expect(netTaxText(0, format)).toBe('Nothing to pay');
  });
});
