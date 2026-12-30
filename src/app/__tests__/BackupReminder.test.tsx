import { seedSaved } from '@/test/seed-saved';
import { type Database, saveKeys, type Statement, startDatabase } from '@/db';
import {
  createMemoryClient,
  createMemoryStorage,
  entrySeed,
  fixedOwnership,
  testEntry,
} from '@/db/testing';
import { openFakeDrive } from '@/db/testing/fake-drive';
import { createFakeLoginPort } from '@/db/testing/fake-login-port';
import { type EntryId, utcMillis } from '@/domain';
import { act, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { ONBOARDED, renderApp } from './helpers/render-app';

vi.mock('@/shared/lib/device-clock', async () =>
  (await import('@/test/mock-device-clock')).deviceClockMock(),
);

const DAY = 86_400_000;
const SEED_AT = Date.parse('2026-12-01T15:00:00Z');
const NO_BACKUP = 'Your data lives only on this device. No Backup yet.';
const lastBackup = (days: number) =>
  `Your data lives only on this device. Last Backup: ${String(days)} days ago.`;

/** An Entry made and last changed at `at`. */
const entryAt = (at: number, id = 'e1') =>
  entrySeed([
    testEntry({
      id: id as EntryId,
      title: 'Lunch',
      createdAt: utcMillis(at),
      updatedAt: utcMillis(at),
    }),
  ]);

const preference = (key: string, value: number) => [
  {
    sql: 'INSERT INTO device_preferences (key, value) VALUES (?, ?)',
    params: [key, String(value)],
  },
];

beforeEach(() => {
  vi.useFakeTimers({ shouldAdvanceTime: true });
  vi.setSystemTime(SEED_AT);
});
afterEach(() => {
  vi.useRealTimers();
  vi.restoreAllMocks();
});

/** Moves the device clock and lets the open tab notice, as a return to the tab does. */
function jumpTo(at: number) {
  act(() => {
    vi.setSystemTime(at);
    document.dispatchEvent(new Event('visibilitychange'));
  });
}

/** Opens the app with `seed`, then moves the clock to `at` (the seed is written at SEED_AT). */
async function openAt(at: number, seed: readonly Statement[], path = '/overview') {
  const held: { database?: Database } = {};
  renderApp({
    path,
    start: async () => {
      const result = await startDatabase({
        checkSupport: () => Promise.resolve({ ok: true, value: true }),
        ownership: fixedOwnership(),
        openClient: createMemoryClient,
        requestPersistence: () => Promise.resolve(),
        storage: createMemoryStorage(),
        login: createFakeLoginPort(),
        drive: openFakeDrive,
      });
      if (result.kind !== 'ready') return result;
      held.database = result.database;
      await seedSaved(result.database.tracker.write(saveKeys.preference('seed'), seed));
      return result;
    },
  });
  await screen.findByRole('navigation', { name: 'Workspaces' });
  jumpTo(at);
  return held;
}

/** Records every file the page downloads. */
function captureDownloads() {
  const files: string[] = [];
  vi.spyOn(URL, 'createObjectURL').mockReturnValue('blob:mock');
  vi.spyOn(URL, 'revokeObjectURL').mockImplementation(() => undefined);
  vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(function (
    this: HTMLAnchorElement,
  ) {
    files.push(this.download);
  });
  return files;
}

describe('the Backup Reminder banner', () => {
  it('shows No Backup yet 14 days after the first Entry', async () => {
    await openAt(SEED_AT + 15 * DAY, [...ONBOARDED, ...entryAt(SEED_AT)]);
    expect(await screen.findByText(NO_BACKUP)).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Back up now' })).toBeEnabled();
    expect(screen.getByRole('button', { name: 'Later' })).toBeInTheDocument();
  });

  it('shows nothing within 14 days of the first Entry', async () => {
    await openAt(SEED_AT + 13 * DAY, [...ONBOARDED, ...entryAt(SEED_AT)]);
    await screen.findByRole('link', { name: '+ New Entry' });
    expect(screen.queryByText(/Your data lives only on this device/)).not.toBeInTheDocument();
  });

  it('shows Last Backup: 20 days ago after a change', async () => {
    await openAt(SEED_AT + 20 * DAY, [
      ...ONBOARDED,
      ...entryAt(SEED_AT + DAY),
      ...preference('lastBackupAt', SEED_AT),
    ]);
    expect(await screen.findByText(lastBackup(20))).toBeInTheDocument();
  });

  it('shows nothing with no Entries', async () => {
    await openAt(SEED_AT + 30 * DAY, ONBOARDED);
    await screen.findByRole('navigation', { name: 'Workspaces' });
    expect(screen.queryByText(/Your data lives only on this device/)).not.toBeInTheDocument();
  });

  it('shows nothing with no change since the last Backup', async () => {
    await openAt(SEED_AT + 30 * DAY, [
      ...ONBOARDED,
      ...entryAt(SEED_AT),
      ...preference('lastBackupAt', SEED_AT + DAY),
    ]);
    await screen.findByRole('navigation', { name: 'Workspaces' });
    expect(screen.queryByText(/Your data lives only on this device/)).not.toBeInTheDocument();
  });

  it('Later hides it, stores a snooze 7 days out, and it comes back after 7 days in the same tab', async () => {
    const at = SEED_AT + 15 * DAY;
    const held = await openAt(at, [...ONBOARDED, ...entryAt(SEED_AT)]);
    const user = userEvent.setup({ advanceTimers: vi.advanceTimersByTime });
    await user.click(await screen.findByRole('button', { name: 'Later' }));
    await waitFor(() => {
      expect(screen.queryByText(NO_BACKUP)).not.toBeInTheDocument();
    });
    const rows = await held.database?.client.query<{ value: string }>(
      `SELECT value FROM device_preferences WHERE key = 'backupReminderSnoozedUntil'`,
    );
    expect(rows).toEqual([{ value: String(at + 7 * DAY) }]);

    jumpTo(at + 6 * DAY);
    expect(screen.queryByText(NO_BACKUP)).not.toBeInTheDocument();
    jumpTo(at + 7 * DAY + 1000);
    expect(await screen.findByText(NO_BACKUP)).toBeInTheDocument();
  });

  it('Back up now downloads the Backup and hides it until a change 14 days later', async () => {
    const files = captureDownloads();
    const at = SEED_AT + 15 * DAY;
    const held = await openAt(at, [...ONBOARDED, ...entryAt(SEED_AT)]);
    const user = userEvent.setup({ advanceTimers: vi.advanceTimersByTime });
    await user.click(await screen.findByRole('button', { name: 'Back up now' }));
    await waitFor(() => {
      expect(files).toEqual(['exospine-backup-2026-12-16.json']);
    });
    await waitFor(() => {
      expect(screen.queryByText(NO_BACKUP)).not.toBeInTheDocument();
    });

    jumpTo(at + 20 * DAY);
    expect(screen.queryByText(/Your data lives only on this device/)).not.toBeInTheDocument();

    const { database } = held;
    if (database === undefined) throw new Error('The app is not open yet.');
    await act(async () => {
      await seedSaved(
        database.tracker.write(saveKeys.preference('change'), [
          { sql: 'UPDATE entries SET updated_at = ? WHERE id = ?', params: [at + 20 * DAY, 'e1'] },
        ]),
      );
    });
    expect(await screen.findByText(lastBackup(20))).toBeInTheDocument();
  });

  it('shows it again when the download fails', async () => {
    vi.spyOn(URL, 'createObjectURL').mockImplementation(() => {
      throw new Error('blocked');
    });
    await openAt(SEED_AT + 15 * DAY, [...ONBOARDED, ...entryAt(SEED_AT)]);
    const user = userEvent.setup({ advanceTimers: vi.advanceTimersByTime });
    await user.click(await screen.findByRole('button', { name: 'Back up now' }));
    expect(await screen.findByText(NO_BACKUP)).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Back up now' })).toBeEnabled();
  });

  it('a Data & Backup download counts as the last Backup', async () => {
    const files = captureDownloads();
    await openAt(SEED_AT + 15 * DAY, [...ONBOARDED, ...entryAt(SEED_AT)], '/settings/data-backup');
    expect(await screen.findByText(NO_BACKUP)).toBeInTheDocument();
    const user = userEvent.setup({ advanceTimers: vi.advanceTimersByTime });
    await user.click(await screen.findByRole('button', { name: 'Download Backup now' }));
    await waitFor(() => {
      expect(files).toHaveLength(1);
    });
    await waitFor(() => {
      expect(screen.queryByText(NO_BACKUP)).not.toBeInTheDocument();
    });
  });
});
