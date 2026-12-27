/** Which Principal row the Tax part of the Loan form reads and writes (#710). */
import type { Statement } from '@/db';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { EXCEEDS, HELP, openLoanTax, SEED, storedTax, till } from './helpers/loan-tax-app';
import { startClock } from './helpers/schedule-app';

vi.mock('@/shared/lib/device-clock', async () =>
  (await import('@/test/mock-device-clock')).deviceClockMock(),
);
beforeEach(startClock);
afterEach(() => {
  vi.useRealTimers();
});

const row = { id: 'more', amount: 5000, occurred_on: '2026-12-31' };
/** A later "Borrow more" of 50.00: the start row again, with its own id, amount and date. */
const MORE: readonly Statement[] = [
  {
    sql: "CREATE TEMP TABLE more AS SELECT * FROM entries WHERE kind = 'loan-principal'",
    params: [],
  },
  {
    sql: 'UPDATE more SET id = ?, amount = ?, occurred_on = ?, tax_amount = NULL, tax_is_manual = 0',
    params: [row.id, row.amount, row.occurred_on],
  },
  { sql: 'INSERT INTO entries SELECT * FROM more', params: [] },
];
const NO_START: Statement = { sql: "DELETE FROM entries WHERE id <> 'more'", params: [] };
type App = Awaited<ReturnType<typeof openLoanTax>>;
const taxes = (app: App) =>
  app.query("SELECT tax_amount FROM entries WHERE kind = 'loan-principal' ORDER BY occurred_on");

describe('the row the Tax part belongs to', () => {
  it('is the start row, not a later "Borrow more"', async () => {
    const app = await openLoanTax([...SEED, ...till(), storedTax(500), ...MORE]);
    expect(app.taxField('Tax Amount').value).toBe('5.00');
    await app.type('Tax Amount', '12');
    await app.save();
    expect(await taxes(app)).toEqual([{ tax_amount: 1200 }, { tax_amount: null }]);
  });

  it('is the row that is first now, once the start row is deleted', async () => {
    const app = await openLoanTax([...SEED, ...till(), storedTax(500), ...MORE, NO_START]);
    await app.press(/^HST/);
    await app.save();
    // 15% within its own 50.00, not within the Principal of the Loan.
    expect(await taxes(app)).toEqual([{ tax_amount: 652 }]);
  });

  it('is none when the Loan has no Principal row, so no tax can be typed and lost', async () => {
    const app = await openLoanTax([...SEED, ...till(), NO_START]);
    expect(app.editor().queryByText(HELP)).toBeNull();
  });
});

describe('an older tax above its amount', () => {
  it('can be put right by the Principal', async () => {
    const app = await openLoanTax([...SEED, ...till(), storedTax(200000)]);
    expect(app.editor().getByText(EXCEEDS)).toBeTruthy();
    await app.type('Loan amount', '3000');
    expect(app.editor().queryByText(EXCEEDS)).toBeNull();
    await app.save();
    expect(await app.start()).toMatchObject({ amount: 300000, tax_amount: 200000 });
  });
});
