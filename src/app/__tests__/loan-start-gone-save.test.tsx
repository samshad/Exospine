/** Saving around a deleted start entry, and the lock lifting after a Restore (#700). */
import { screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import {
  type App,
  carLoan,
  deleteInEntries,
  expectLockedAtMarch,
  expectOpenAtJanuary,
  openForm,
  openStored,
  openWithoutStart,
  principals,
  restoreFromBin,
} from './helpers/loan-start-gone';

vi.mock('@/shared/lib/device-clock', async () =>
  (await import('@/test/mock-device-clock')).deviceClockMock(),
);
beforeEach(() => {
  vi.useFakeTimers({ shouldAdvanceTime: true, toFake: ['Date'] });
  vi.setSystemTime(new Date('2026-05-15T15:00:00Z'));
});
afterEach(() => {
  vi.useRealTimers();
});

/** Every amount of money the Loan page shows. */
async function pageTotals(app: App, name: string) {
  await app.go('/plan/loans/l1');
  await screen.findByRole('heading', { name });
  await app.settle();
  return document.body.textContent.match(/\$[\d,]+\.\d\d/g) ?? [];
}

describe('a new name while the start entry is deleted', () => {
  it('is saved, and the Loan page totals, the amount and the date stay', async () => {
    const app = await openWithoutStart();
    const before = await pageTotals(app, 'Car loan');
    expect(before).toContain('$200.00');
    expect(before).toContain('$100.00');
    const form = await openForm(app);
    await form.type('Loan name', 'Van loan');
    await form.save();
    expect(await app.query('SELECT name FROM loans')).toEqual([{ name: 'Van loan' }]);
    expect(await principals(app)).toEqual({
      principal: 115000,
      rows: [['more', 20000, '2026-03-01']],
    });
    expect(await pageTotals(app, 'Van loan')).toEqual(before);
    expectLockedAtMarch(await openForm(app, 'Van loan'));
  }, 60_000);

  it('is saved when more was paid back than the entry that is left', async () => {
    const app = await openStored('/entries', [
      ...carLoan(),
      { sql: `UPDATE entries SET amount = 50000 WHERE id = 'paid'`, params: [] },
    ]);
    await deleteInEntries(app, 'start');
    const form = await openForm(app);
    expect(form.locked()).toHaveTextContent('200.00');
    await form.type('Loan name', 'Van loan');
    await form.save();
    expect(screen.queryByText(/Enter at least/)).toBeNull();
    expect(screen.queryByRole('dialog', { name: 'Edit loan' })).toBeNull();
    expect(await app.query('SELECT name FROM loans')).toEqual([{ name: 'Van loan' }]);
    expect(await principals(app)).toEqual({
      principal: 115000,
      rows: [['more', 20000, '2026-03-01']],
    });
  }, 60_000);
});

describe('the start entry restored from Recently Deleted', () => {
  it('opens both fields again, and a new amount saves', async () => {
    const app = await openWithoutStart();
    expectLockedAtMarch(await openForm(app));
    await restoreFromBin(app, '1,150.00');
    const form = await openForm(app);
    expectOpenAtJanuary(form);
    await form.type('Loan amount', '1200');
    await form.save();
    expect(await principals(app)).toEqual({
      principal: 120000,
      rows: [
        ['start', 120000, '2026-01-10'],
        ['more', 20000, '2026-03-01'],
      ],
    });
  }, 60_000);
});

describe('a Loan whose start entry is there', () => {
  it('shows a saved new amount again, editable, with no reason line', async () => {
    const app = await openStored('/plan/loans/l1', carLoan());
    const form = await openForm(app);
    expectOpenAtJanuary(form);
    await form.type('Loan amount', '1200');
    await form.save();
    expect((await principals(app)).principal).toBe(120000);
    expectOpenAtJanuary(await openForm(app), '1200.00');
  }, 60_000);
});
