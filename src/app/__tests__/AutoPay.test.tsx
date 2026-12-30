import { saveKeys, startDatabase, type Database } from '@/db';
import {
  createMemoryClient,
  createMemoryStorage,
  entrySeed,
  fixedOwnership,
  type MemoryClient,
} from '@/db/testing';
import { openFakeDrive } from '@/db/testing/fake-drive';
import { createFakeLoginPort } from '@/db/testing/fake-login-port';
import { setDeviceClock } from '@/test/mock-device-clock';
import { act, screen, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { stateOf, sub } from './helpers/auto-pay-rows';
import { ONBOARDED, renderApp } from './helpers/render-app';
import { closed, editor, openSchedule } from './helpers/schedule-app';

vi.mock('@/shared/lib/device-clock', async () =>
  (await import('@/test/mock-device-clock')).deviceClockMock(),
);

const PAID_ONE = 'Paid 1 scheduled entry automatically.';
const MINUTE = 60_000;

// 2026-12-12 11:00 in Halifax (the test device zone).
beforeEach(() => {
  vi.useFakeTimers({ shouldAdvanceTime: true });
  vi.setSystemTime(new Date('2026-12-12T15:00:00Z'));
});
afterEach(() => {
  vi.useRealTimers();
});

const advance = (ms: number) => act(() => vi.advanceTimersByTimeAsync(ms));
/** The app has opened and its open-time run has had time to finish. */
async function opened(app: ReturnType<typeof openSchedule>) {
  await vi.waitFor(async () => {
    expect(await app.rows()).toHaveLength(1);
  });
  await advance(2_000);
}
const returnToTab = () => {
  act(() => {
    document.dispatchEvent(new Event('visibilitychange'));
  });
};

describe('auto-pay at app open (stories 104, 112)', () => {
  it('pays what is due, leaves the future waiting and shows one toast without Undo', async () => {
    const app = openSchedule(
      '/',
      entrySeed([sub('due', '2026-12-05'), sub('later', '2026-12-20')]),
    );
    expect(await screen.findByText(PAID_ONE)).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Undo' })).toBeNull();
    expect(stateOf(await app.rows())).toEqual([
      'posted 2026-12-05',
      'scheduled 2026-12-20',
      'scheduled 2027-01-05',
    ]);
  });

  it('opens an auto-paid Entry and edits it like any paid one, and it stays Posted (story 112)', async () => {
    const app = openSchedule('/entries', entrySeed([sub('due', '2026-12-05')]));
    expect(await screen.findByText(PAID_ONE)).toBeInTheDocument();
    await app.user.click(await screen.findByText('due', { selector: 'a, button, span, p' }));
    const dialog = await editor('Edit entry');
    const title = within(dialog).getByLabelText('Title (optional)');
    await app.user.clear(title);
    await app.user.type(title, 'Rent');
    await app.user.click(within(dialog).getByRole('button', { name: 'Save' }));
    await closed('Edit entry');
    await vi.waitFor(async () => {
      expect(await app.rows()).toMatchObject([
        { title: 'Rent', status: 'posted' },
        { status: 'scheduled' },
      ]);
    });
  });

  it('pays nothing and shows no toast when nothing is due', async () => {
    const app = openSchedule('/', entrySeed([sub('later', '2026-12-20')]));
    await opened(app);
    // Checked inside a toast's 4-second life: a "Paid 0" toast would still be on screen here.
    expect(screen.queryByText(/scheduled entr/)).toBeNull();
    expect(stateOf(await app.rows())).toEqual(['scheduled 2026-12-20']);
  });
});

describe('when auto-pay runs again (stories 104, 112)', () => {
  it('pays at local midnight while the app is open', async () => {
    vi.setSystemTime(new Date('2026-12-13T03:58:00Z')); // Dec 12, 23:58 in Halifax
    const app = openSchedule('/', entrySeed([sub('rent', '2026-12-13')]));
    await opened(app);
    await advance(30_000);
    expect(stateOf(await app.rows())).toEqual(['scheduled 2026-12-13']);

    await advance(2 * MINUTE);
    expect(await screen.findByText(PAID_ONE)).toBeInTheDocument();
    expect(stateOf(await app.rows())).toEqual(['posted 2026-12-13', 'scheduled 2027-01-13']);
  });

  it('pays what came due while the tab was away when the tab returns', async () => {
    const app = openSchedule('/', entrySeed([sub('later', '2026-12-20')]));
    await opened(app);
    await app.write(
      "UPDATE entries SET due_on = '2026-12-12', occurred_on = '2026-12-12', series_on = '2026-12-12'",
    );
    returnToTab();
    expect(await screen.findByText(PAID_ONE)).toBeInTheDocument();
    expect(stateOf(await app.rows())).toEqual(['posted 2026-12-12', 'scheduled 2027-01-12']);
  });

  it('does not run at the hourly same-date re-check, only at tab return (Q3)', async () => {
    const app = openSchedule('/', entrySeed([sub('later', '2026-12-20')]));
    await opened(app);
    await app.write(
      "UPDATE entries SET due_on = '2026-12-12', occurred_on = '2026-12-12', series_on = '2026-12-12'",
    );

    await advance(61 * MINUTE); // one hourly tick, still Dec 12
    expect(screen.queryByText(PAID_ONE)).toBeNull();
    expect(stateOf(await app.rows())).toEqual(['scheduled 2026-12-12']);

    returnToTab();
    expect(await screen.findByText(PAID_ONE)).toBeInTheDocument();
    expect(stateOf(await app.rows())).toEqual(['posted 2026-12-12', 'scheduled 2027-01-12']);
  });
});

describe('today is the device zone at run time (story 105)', () => {
  it('pays an entry due tomorrow in Halifax once the device is in Auckland', async () => {
    setDeviceClock({ zone: 'Pacific/Auckland' }); // 2026-12-13 04:00 there
    const app = openSchedule('/', entrySeed([sub('rent', '2026-12-13')]));
    expect(await screen.findByText(PAID_ONE)).toBeInTheDocument();
    expect(stateOf(await app.rows())).toEqual(['posted 2026-12-13', 'scheduled 2027-01-13']);
  });

  it('leaves the same entry waiting in Halifax', async () => {
    const app = openSchedule('/', entrySeed([sub('rent', '2026-12-13')]));
    await opened(app);
    await advance(MINUTE);
    expect(stateOf(await app.rows())).toEqual(['scheduled 2026-12-13']);
  });
});

describe('a failing auto-pay write (story 114)', () => {
  it('is kept and retried by the Save Tracker, and nothing is paid twice', async () => {
    const control = { failing: false };
    let database: Database | undefined;
    const start = async () => {
      const result = await startDatabase({
        checkSupport: () => Promise.resolve({ ok: true, value: true }),
        ownership: fixedOwnership(),
        openClient: async (): Promise<MemoryClient> => {
          const real = await createMemoryClient();
          return {
            ...real,
            transaction: async (statements) => {
              if (control.failing) throw new Error('disk full');
              await real.transaction(statements);
            },
          };
        },
        requestPersistence: () => Promise.resolve(),
        storage: createMemoryStorage(),
        login: createFakeLoginPort(),
        drive: openFakeDrive,
      });
      if (result.kind !== 'ready') throw new Error('database did not start');
      await result.database.tracker.write(saveKeys.preference('seed'), [
        ...ONBOARDED,
        ...entrySeed([sub('rent', '2026-12-05')]),
      ]);
      database = result.database;
      control.failing = true;
      return result;
    };
    renderApp({ start });
    await vi.waitFor(() => {
      expect(database?.tracker.getState().unsavedCount).toBe(1);
    });
    expect(screen.queryByText(PAID_ONE)).toBeNull();

    control.failing = false;
    expect(await database?.tracker.flush()).toBe(true);
    const rows = () =>
      database?.client.query<{ status: string; due_on: string }>(
        'SELECT status, due_on FROM entries',
      ) ?? Promise.resolve([]);
    expect(stateOf(await rows())).toEqual(['posted 2026-12-05', 'scheduled 2027-01-05']);

    returnToTab();
    await advance(2_000);
    expect(stateOf(await rows())).toEqual(['posted 2026-12-05', 'scheduled 2027-01-05']);
  });
});
