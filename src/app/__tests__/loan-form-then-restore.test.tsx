/** A save of the Loan form, then the single Restore of the deleted start row (#700, #710). */
import { screen, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { itemRow } from './helpers/bin-app';
import { formWithoutStart } from './helpers/loan-start-deleted';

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

/** Restores the start row alone on the Recently Deleted page. */
async function restoreStart({ app }: Awaited<ReturnType<typeof formWithoutStart>>) {
  await app.go('/settings/recently-deleted');
  await app.user.click(within(await itemRow('Car loan')).getByRole('button', { name: 'Restore' }));
  await app.settle();
}

const principalRows = ({ app }: Awaited<ReturnType<typeof formWithoutStart>>) =>
  app.query<{ id: string; amount: number }>(
    `SELECT id, amount FROM entries
     WHERE loan_id = 'l1' AND kind = 'loan-principal' ORDER BY occurred_on`,
  );

describe('the deleted start row after a save of the Loan form', () => {
  it('is refused once its 1,150.00 was typed and saved, so it does not count twice', async () => {
    const form = await formWithoutStart();
    await form.type('Loan amount', '1150');
    expect(await form.save()).toEqual({
      principal: 115000,
      rows: [['more', 115000, '2026-03-01']],
    });
    await restoreStart(form);
    const dialog = await screen.findByRole('dialog', { name: 'Cannot restore entry' });
    expect(
      within(dialog).getByText(
        'This entry is dated before the loan starts, so it cannot be restored.',
      ),
    ).toBeVisible();
    expect(await principalRows(form)).toEqual([{ id: 'more', amount: 115000 }]);
    expect(await form.app.query('SELECT item_id FROM recently_deleted')).toEqual([
      { item_id: 'start' },
    ]);
  }, 60_000);

  it('comes back when only a new name was saved, and Started is 1,350.00', async () => {
    const form = await formWithoutStart();
    await form.type('Loan name', 'Van loan');
    await form.save();
    await restoreStart(form);
    expect(await screen.findByText('Entry restored')).toBeVisible();
    expect(await principalRows(form)).toEqual([
      { id: 'start', amount: 115000 },
      { id: 'more', amount: 20000 },
    ]);
    await form.app.go('/plan/loans/l1');
    expect(await screen.findByRole('heading', { name: 'Van loan' })).toBeVisible();
    expect((await screen.findAllByText('$1,350.00 CAD')).length).toBeGreaterThan(0);
  }, 60_000);
});
