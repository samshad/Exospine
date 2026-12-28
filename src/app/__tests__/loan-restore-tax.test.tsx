/** A Restore never leaves a Loan tax that does not count (#700: L583, L606, L650). */
import { act, screen, waitFor, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { itemRow, lunch } from './helpers/bin-app';
import {
  BIN_PATH,
  binSeed,
  loanSeed,
  openOver,
  principal,
  SENTENCE,
} from './helpers/loan-restore-tax-app';
import { startClock } from './helpers/schedule-app';

vi.mock('@/shared/lib/device-clock', async () =>
  (await import('@/test/mock-device-clock')).deviceClockMock(),
);
beforeEach(startClock);
afterEach(() => {
  vi.useRealTimers();
});

/** L606: the start of Jan 10 is deleted; "more", made later that day, has a tax of its own. */
const sameDay = () =>
  binSeed(
    [principal('more', 20000, '2026-01-10', 16, 2000)],
    [principal('start', 115000, '2026-01-10', 15, 15000)],
  );

const STILL_DELETED = {
  live: [{ id: 'more', amount: 20000, occurred_on: '2026-01-10', tax_amount: 2000 }],
  bin: [{ item_id: 'start' }],
};

type App = ReturnType<typeof openOver>;

async function refuse(app: App) {
  await app.user.click(await app.restoreButton('start'));
  const dialog = await app.refusal();
  expect(within(dialog).getByText(SENTENCE)).toBeVisible();
  await app.settle();
  return dialog;
}

const gone = () =>
  waitFor(() => {
    expect(screen.queryByRole('dialog')).toBeNull();
  });

describe('single Restore of a deleted start beside a same-day "Borrow more" with tax (L606)', () => {
  it('is refused with the new sentence, and nothing stored changes', async () => {
    const app = openOver(sameDay());
    await itemRow('start');
    const before = await app.stored();
    await refuse(app);
    expect(await app.stored()).toEqual(before);
    expect(await app.rows()).toEqual(STILL_DELETED);
    expect(screen.queryByText('Entry restored')).toBeNull();
  });

  it('is still in Recently Deleted after a reload that follows the refusal', async () => {
    const app = openOver(sameDay());
    await refuse(app);
    app.reload();
    expect(await itemRow('start')).toBeVisible();
    expect(screen.queryByRole('dialog')).toBeNull();
    expect(await app.rows()).toEqual(STILL_DELETED);
  });

  // SRS 03 "Back": Back closes the top page (also SRS 01). No line says it closes only a dialog.
  it('shows Settings on one Back, with the dialog gone and the row still deleted', async () => {
    const app = openOver(sameDay());
    await refuse(app);
    const before = await app.stored();
    await app.go(-1);
    await waitFor(() => {
      expect(app.at()).toBe('/settings');
    });
    await gone();
    expect(await app.stored()).toEqual(before);
    await app.go(BIN_PATH);
    expect(await itemRow('start')).toBeVisible();
    expect(screen.queryByRole('dialog')).toBeNull();
    expect(await app.stored()).toEqual(before);
  });

  it('leaves the untouched page on one Back', async () => {
    const app = openOver(sameDay());
    await itemRow('start');
    const before = await app.stored();
    await app.go(-1);
    await waitFor(() => {
      expect(app.at()).toBe('/settings');
    });
    expect(screen.queryByRole('dialog')).toBeNull();
    expect(await app.stored()).toEqual(before);
  });

  it('shows one dialog and writes nothing on a double press of Restore', async () => {
    const app = openOver(sameDay());
    const button = await app.restoreButton('start');
    const before = await app.stored();
    act(() => {
      button.click();
      button.click();
    });
    const dialog = await app.refusal();
    await app.settle();
    expect(screen.getAllByRole('dialog')).toHaveLength(1);
    expect(within(dialog).getByText(SENTENCE)).toBeVisible();
    await app.user.click(within(dialog).getByRole('button', { name: 'OK' }));
    await gone();
    await app.settle();
    expect(screen.queryByRole('dialog')).toBeNull();
    expect(await app.stored()).toEqual(before);
  });

  it('goes through once the tax of the live start is removed in the Loan form', async () => {
    const app = openOver(sameDay());
    await app.user.click(within(await refuse(app)).getByRole('button', { name: 'OK' }));
    await gone();

    await app.go('/plan/loans/l1/edit');
    const form = await screen.findByRole('dialog', { name: 'Edit loan' });
    await within(form).findByDisplayValue('Car loan');
    await app.settle();
    await app.user.click(within(form).getByRole('button', { name: 'No tax' }));
    await app.user.click(within(form).getByRole('button', { name: /^Save$/ }));
    await app.settle();
    expect((await app.rows()).live).toEqual([
      { id: 'more', amount: 20000, occurred_on: '2026-01-10', tax_amount: null },
    ]);

    await app.go(BIN_PATH);
    await app.user.click(await app.restoreButton('start'));
    expect(await screen.findByText('Entry restored')).toBeVisible();
    expect(await app.rows()).toEqual({
      live: [
        { id: 'start', amount: 115000, occurred_on: '2026-01-10', tax_amount: 15000 },
        { id: 'more', amount: 20000, occurred_on: '2026-01-10', tax_amount: null },
      ],
      bin: [],
    });
  }, 60_000);
});

describe('a Restore that would move the tax off the start', () => {
  it('keeps an earlier "Borrow more" in Recently Deleted on "Restore all" (L583)', async () => {
    const app = openOver(
      binSeed(
        [principal('start', 115000, '2026-03-05', 15, 15000)],
        [principal('more', 20000, '2026-03-01'), lunch('n1')],
      ),
    );
    await app.user.click(await screen.findByRole('button', { name: 'Restore all' }));
    expect(
      await screen.findByText(
        '1 entry restored. 1 entry stayed in Recently Deleted because it cannot be restored yet. Restore it on its own to see why.',
      ),
    ).toBeVisible();
    expect(await app.rows()).toEqual({
      live: [{ id: 'start', amount: 115000, occurred_on: '2026-03-05', tax_amount: 15000 }],
      bin: [{ item_id: 'more' }],
    });
  });

  it('refuses a later row with tax while the start has none (L650)', async () => {
    const app = openOver(
      binSeed(
        [principal('first', 20000, '2026-01-05')],
        [principal('start', 115000, '2026-01-10', 15, 15000)],
      ),
    );
    await itemRow('start');
    const before = await app.stored();
    await refuse(app);
    expect(await app.stored()).toEqual(before);
  });
});

describe('Undo right after deleting the start, with a same-day "Borrow more" left', () => {
  const COLUMNS = `SELECT id, amount, occurred_on, created_at, tax_amount, tax_is_manual
    FROM entries ORDER BY id`;

  it.each([
    ['without tax', undefined],
    ['with a tax of its own', 2000],
  ])('brings the row back as it was, the other row %s', async (_, tax) => {
    const app = openOver(
      loanSeed(
        principal('start', 115000, '2026-01-10', 15, 15000),
        principal('more', 20000, '2026-01-10', 16, tax),
      ),
      '/entries/start',
      '/entries',
    );
    const editor = await screen.findByRole('dialog', { name: 'Edit entry' });
    const remove = await within(editor).findByRole('button', { name: 'Delete' });
    const before = await app.query(COLUMNS);
    await app.user.click(remove);
    const undo = await screen.findByRole('button', { name: 'Undo' });
    expect((await app.rows()).bin).toEqual([{ item_id: 'start' }]);
    await app.user.click(undo);
    await app.settle();
    expect(await app.query(COLUMNS)).toEqual(before);
    expect((await app.rows()).bin).toEqual([]);
    expect(screen.queryByRole('dialog', { name: 'Cannot restore entry' })).toBeNull();
    expect(screen.queryByText(SENTENCE)).toBeNull();
  });
});
