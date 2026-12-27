import { isTooLarge, TOO_LARGE, type TotalAmount } from '@/domain';
import { describe, expect, it } from 'vitest';

import { closeWarning } from '../close-account';

const amountText = (value: TotalAmount) =>
  isTooLarge(value) ? 'Too large to show' : `${String(value)} cents`;

describe('closeWarning', () => {
  it.each(['credit-card', 'checking'] as const)(
    'keeps the "money is gone" line for a %s balance too large to show',
    (type) => {
      expect(closeWarning(TOO_LARGE, type, amountText)).toBe(
        "Balance is Too large to show. If that money is gone, correct the balance to zero first \u2014 you can't after closing.",
      );
    },
  );
});
