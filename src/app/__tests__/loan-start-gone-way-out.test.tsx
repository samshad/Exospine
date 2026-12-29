/** Life after the start entry is deleted for good, and the way back to an editable Loan (#700). */
import { bookSeed } from '@/db/testing';
import { screen, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import {
  type App,
  binRow,
  carLoan,
  deleteInEntries,
  expectLockedAtMarch,
  expectOpenAtJanuary,
  openForm,
  openStored,
  openWithoutStart,
  restoreFromBin,
  storedLoan,
} from './helpers/loan-start-gone';
import { SHOP, TAX_ON } from './helpers/tax-entry-seed';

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

async function borrowMore(app: App, amount: string) {
  await app.go('/plan/loans/l1');
  await app.user.click(await screen.findByRole('button', { name: 'Borrow more' }));
  const dialog = await screen.findByRole('dialog', { name: 'Borrow more' });
  await app.user.type(await within(dialog).findByLabelText('Amount'), amount);
  await app.user.click(within(dialog).getByRole('button', { name: 'Borrow more' }));
  await app.settle();
}

const principalAmounts = async (app: App) =>
  (
    await app.query<{ amount: number }>(
      `SELECT amount FROM entries WHERE kind = 'loan-principal' ORDER BY occurred_on`,
    )
  ).map((row) => row.amount);

describe('the start entry deleted for good on a Flexible Loan', () => {
  it('stays locked, and "Borrow more" still adds its entry', async () => {
    const app = await openWithoutStart();
    const row = await binRow(app, '1,150.00');
    await app.user.click(row.getByRole('button', { name: 'Delete forever' }));
    const confirm = await screen.findByRole('dialog', { name: 'Delete forever?' });
    await app.user.click(within(confirm).getByRole('button', { name: 'Delete forever' }));
    await app.settle();
    expect(await app.query('SELECT item_id FROM recently_deleted')).toEqual([]);
    expectLockedAtMarch(await openForm(app));
    await borrowMore(app, '50');
    expect(await principalAmounts(app)).toEqual([20000, 5000]);
    expectLockedAtMarch(await openForm(app));
  }, 60_000);
});

describe('the way out when the later entry has a tax', () => {
  it('deletes the later entry, restores the first and adds the later one again', async () => {
    const app = await openStored('/entries', [
      ...bookSeed([SHOP]),
      TAX_ON,
      ...carLoan({ bookId: SHOP.id }),
      { sql: "UPDATE entries SET tax_amount = 2000, tax_is_manual = 1 WHERE id = 'more'" },
    ]);
    await deleteInEntries(app, 'start');
    expectLockedAtMarch(await openForm(app));

    await app.go('/settings/recently-deleted');
    const before = await storedLoan(app);
    await restoreFromBin(app, '1,150.00');
    const refusal = await screen.findByRole('dialog', { name: 'Cannot restore entry' });
    expect(
      within(refusal).getByText(
        'This entry is dated before the loan starts, so it cannot be restored.',
      ),
    ).toBeVisible();
    expect(await storedLoan(app)).toEqual(before);
    await app.user.click(within(refusal).getByRole('button', { name: 'OK' }));

    await deleteInEntries(app, 'more');
    await restoreFromBin(app, '1,150.00');
    expect(await principalAmounts(app)).toEqual([115000]);
    expectOpenAtJanuary(await openForm(app));

    await borrowMore(app, '200');
    expect(await principalAmounts(app)).toEqual([115000, 20000]);
    expectOpenAtJanuary(await openForm(app));
  }, 90_000);
});
