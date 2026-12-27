/** A long rate name wraps in "Edit <name>" instead of pushing the form sideways (#710). */
import { afterEach, beforeEach, expect, it, vi } from 'vitest';

import { openLoanTax, SEED, till } from './helpers/loan-tax-app';
import { startClock } from './helpers/schedule-app';
import { rateRow } from './helpers/tax-entry-seed';

vi.mock('@/shared/lib/device-clock', async () =>
  (await import('@/test/mock-device-clock')).deviceClockMock(),
);
beforeEach(startClock);
afterEach(() => {
  vi.useRealTimers();
});

const NAME = 'HarmonizedSalesTaxOfNewfoundlandAndLabrador';

it('lets "Edit <name>" wrap and shrink', async () => {
  const app = await openLoanTax([...SEED, ...till(), rateRow('long', NAME, 14975)]);
  await app.press(new RegExp(`^${NAME}`));
  const edit = app.editor().getByRole('button', { name: `Edit ${NAME}` });
  // Without `shrink` the button keeps the width of its longest line (`shrink-0` of Button).
  expect(edit).toHaveClass('shrink', 'max-w-full', 'whitespace-normal', 'wrap-anywhere');
  expect(edit).not.toHaveClass('shrink-0');
});
