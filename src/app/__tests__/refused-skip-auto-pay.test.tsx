import { accountStatement, entrySeed, testAccount } from '@/db/testing';
import type { AccountId } from '@/domain';
import { SKIP_FAILED_TEXT } from '@/domain/schedule/resolution-texts';
import { act, screen, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { stateOf, sub } from './helpers/auto-pay-rows';
import { ACCOUNT_GONE, deleteAccountElsewhere } from './helpers/deleted-account';
import { editor, openSchedule } from './helpers/schedule-app';

// 2026-12-12 11:00 in Halifax (the test device zone).
beforeEach(() => {
  vi.useFakeTimers({ shouldAdvanceTime: true });
  vi.setSystemTime(new Date('2026-12-12T15:00:00Z'));
});
afterEach(() => {
  vi.useRealTimers();
});

const RETRYING = '1 change not saved. Retrying…';
const AUTO_PAY_FAILED_TEXT = 'Auto-pay did not run.';
const chq = 'chq' as AccountId;
/** A monthly Subscription on Chequing, due tomorrow: its Skip or payment adds the next one there. */
const openRent = (path: string) =>
  openSchedule(path, [
    accountStatement(testAccount({ id: chq, name: 'Chequing' })),
    ...entrySeed([sub('rent', '2026-12-13', { accountId: chq })]),
  ]);
type App = ReturnType<typeof openRent>;

const refuse = (app: App) => deleteAccountElsewhere(app, 'chq');
/** Deletes the Account only while the payment is written, so its plan still saw it. */
const refuseLate = async (app: App) => {
  await app.write(`INSERT INTO delete_markers
    (id, table_name, row_id, deleted_at, created_at, updated_at)
    VALUES ('late', 'accounts', 'chq', 1, 1, 1)`);
  await app.write(`CREATE TRIGGER late_delete BEFORE UPDATE ON entries
    BEGIN DELETE FROM accounts WHERE id = 'chq'; END`);
};
/** Makes every later write to an Entry fail in storage, as a full disk does. */
const breakStorage = (app: App) =>
  app.write(`CREATE TRIGGER full_disk BEFORE UPDATE ON entries
    BEGIN SELECT RAISE(ABORT, 'disk full'); END`);

const WAITING = ['scheduled 2026-12-13'];

const PLACES = {
  'on its row': async (fault: (app: App) => Promise<unknown> | undefined) => {
    const app = openRent('/entries/scheduled');
    const row = (await screen.findByRole('button', { name: /rent/ })).closest('li');
    if (row === null) throw new Error('no row');
    await fault(app);
    await app.user.click(within(row).getByRole('button', { name: 'Skip' }));
    return app;
  },
  'in the editor': async (fault: (app: App) => Promise<unknown> | undefined) => {
    const app = openRent('/entries/rent');
    const dialog = await editor('Edit entry');
    await fault(app);
    await app.user.click(within(dialog).getByRole('button', { name: 'Skip' }));
    return app;
  },
};

describe.each(Object.entries(PLACES))('A Skip %s', (_place, skip) => {
  it('that was refused says so with the reason', async () => {
    const app = await skip(refuse);
    expect(await screen.findByText(SKIP_FAILED_TEXT)).toBeVisible();
    expect(screen.getByText(ACCOUNT_GONE)).toBeVisible();
    expect(screen.queryByText('Skipped.')).toBeNull();
    expect(stateOf(await app.rows())).toEqual(WAITING);
  });

  it('that storage failed is left to the save banner', async () => {
    await skip(breakStorage);
    // In the editor, which waits for it, the same line shows a second time.
    expect((await screen.findAllByText(RETRYING))[0]).toBeVisible();
    expect(screen.queryByText(SKIP_FAILED_TEXT)).toBeNull();
  });
});

describe('Auto-pay on the due day', () => {
  /** The app was open yesterday; the person comes back to the tab on the due day. */
  const nextDay = async (fault: (app: App) => Promise<unknown> | undefined) => {
    const app = openRent('/entries/scheduled');
    await screen.findByRole('button', { name: /rent/ });
    await act(() => vi.advanceTimersByTimeAsync(2_000));
    await fault(app);
    vi.setSystemTime(new Date('2026-12-13T15:00:00Z'));
    act(() => {
      document.dispatchEvent(new Event('visibilitychange'));
    });
    return app;
  };

  it('leaves a row on a deleted Account waiting, without a word', async () => {
    const app = await nextDay(refuse);
    await act(() => vi.advanceTimersByTimeAsync(2_000));
    expect(screen.queryByText(AUTO_PAY_FAILED_TEXT)).toBeNull();
    expect(stateOf(await app.rows())).toEqual(WAITING);
  });

  it('that was refused says so with the reason', async () => {
    const app = await nextDay(refuseLate);
    expect(await screen.findByText(AUTO_PAY_FAILED_TEXT)).toBeVisible();
    expect(screen.getByText(ACCOUNT_GONE)).toBeVisible();
    expect(stateOf(await app.rows())).toEqual(WAITING);
  });

  it('that storage failed is left to the save banner', async () => {
    await nextDay(breakStorage);
    expect(await screen.findByText(RETRYING)).toBeVisible();
    expect(screen.queryByText(AUTO_PAY_FAILED_TEXT)).toBeNull();
  });
});
