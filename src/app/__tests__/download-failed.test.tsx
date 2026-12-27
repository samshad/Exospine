import type { SqlValue, StartupResult, Statement } from '@/db';
import { createSavedReportStatements } from '@/db/repositories/saved-reports-repository';
import { entrySeed } from '@/db/testing';
import {
  type CategoryId,
  type CivilDate,
  CUSTOM_REPORT_STATE_VERSION,
  DEFAULT_ACCOUNT_ID,
  DEFAULT_VIEW_SETTINGS,
  EMPTY_REPORT_FILTER,
  type SavedReportId,
  utcMillis,
} from '@/domain';
import { mockMediaWidth } from '@/test/mock-media-width';
import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { toast } from 'sonner';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { controlledStart } from './helpers/controlled-start';
import { ONBOARDED, renderApp } from './helpers/render-app';
import { sale, taxSeed } from './helpers/tax-entry-seed';

vi.mock('@/shared/lib/device-clock', async () =>
  (await import('@/test/mock-device-clock')).deviceClockMock(),
);

const CSV_FAILED = "Couldn't make the file. Nothing was downloaded.";
const BACKUP_FAILED = "Couldn't download backup. Nothing was downloaded.";
const NO_BACKUP = 'Your data lives only on this device. No Backup yet.';

const day = { occurredOn: '2026-12-03' as CivilDate };
const report = createSavedReportStatements(
  {
    id: 'r1' as SavedReportId,
    name: 'Q4 Clinic',
    state: {
      version: CUSTOM_REPORT_STATE_VERSION,
      filter: EMPTY_REPORT_FILTER,
      view: DEFAULT_VIEW_SETTINGS,
    },
    sortOrder: 0,
    createdAt: utcMillis(1),
    updatedAt: utcMillis(1),
  },
  utcMillis(1),
);
const SEED = taxSeed(
  ...entrySeed([
    sale('Sale', day),
    sale('Paint', {
      ...day,
      direction: 'outflow',
      categoryId: 'cat-groceries' as CategoryId,
      accountId: DEFAULT_ACCOUNT_ID,
      taxRate: null,
      taxAmount: null,
    }),
  ]),
  ...report,
);

beforeEach(() => {
  vi.useFakeTimers({ shouldAdvanceTime: true });
  vi.setSystemTime(new Date('2026-12-12T15:00:00Z'));
  mockMediaWidth(1280);
  window.sessionStorage.clear();
});
afterEach(() => {
  toast.dismiss();
  vi.restoreAllMocks();
  vi.useRealTimers();
});

/** Records each downloaded file; while `blocked` is set the browser refuses to make one. */
function browserDownloads() {
  const browser = { blocked: false, files: [] as string[], blobs: [] as Blob[] };
  vi.spyOn(URL, 'createObjectURL').mockImplementation((made) => {
    if (browser.blocked) throw new Error('blocked by the browser');
    if (made instanceof Blob) browser.blobs.push(made);
    return 'blob:x';
  });
  vi.spyOn(URL, 'revokeObjectURL').mockImplementation(() => undefined);
  vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(function (
    this: HTMLAnchorElement,
  ) {
    browser.files.push(this.download);
  });
  return browser;
}

function open(path: string, seed: readonly Statement[] = SEED) {
  const browser = browserDownloads();
  const controlled = controlledStart(seed);
  let started: StartupResult | undefined;
  renderApp({
    path,
    historyKey: 'k1',
    start: async () => (started ??= await controlled.start()),
  });
  const query = (sql: string) => {
    if (started?.kind !== 'ready') throw new Error('not ready');
    return started.database.client.query<Record<string, SqlValue>>(sql);
  };
  const user = userEvent.setup({ advanceTimers: vi.advanceTimersByTime });
  return { browser, control: controlled.control, query, user };
}

type App = ReturnType<typeof open>;

/** Presses the download button once it is free, and the menu item when it opens a menu. */
async function press(app: App, name: string, item?: string) {
  const button = await screen.findByRole('button', { name });
  await waitFor(() => {
    expect(button).toBeEnabled();
  });
  await app.user.click(button);
  if (item !== undefined) {
    await app.user.click(await screen.findByRole('menuitem', { name: item }));
  }
}

type Failure = 'the read fails' | 'the download is blocked';

function setFailure(app: App, failure: Failure | null) {
  app.control.failReads = failure === 'the read fails' ? /FROM entries/ : null;
  app.browser.blocked = failure === 'the download is blocked';
}

const TAX = '/reports/tax?period=2026-Q4&book=all';
const SETTINGS = '/settings/data-backup';
interface Place {
  readonly place: string;
  readonly path: string;
  readonly name: string;
  /** The menu item, when the button opens a menu. */
  readonly item?: string;
  readonly text?: string;
  /** A text that shows once the page has read what it downloads. */
  readonly ready?: string | RegExp;
}
const CSV = 'Download CSV';
const READING: readonly Place[] = [
  { place: 'Entries', path: '/entries', name: CSV },
  { place: 'Monthly Ledger', path: '/reports?month=2026-12', name: CSV },
  { place: 'Custom Report', path: '/reports/custom/r1', name: 'CSV' },
  { place: 'Tax Report entries', path: TAX, name: CSV, item: 'Entries' },
  { place: 'Full Ledger', path: SETTINGS, name: 'Export Full Ledger CSV' },
  { place: 'Backup', path: SETTINGS, name: 'Download Backup now', text: BACKUP_FAILED },
  { place: 'Backup Reminder', path: '/overview', name: 'Back up now', text: BACKUP_FAILED },
];
/** These write what is on screen, so only the download itself can fail. */
const ON_SCREEN: readonly Place[] = [
  { place: 'Tax Report figures', path: TAX, name: CSV, item: 'Figures' },
  {
    place: 'Category report',
    path: '/reports/category?month=2026-12',
    name: CSV,
    ready: 'Spent in December',
  },
  { place: 'Summary', path: '/reports/summary?month=2026-12', name: CSV, ready: 'Income' },
  {
    place: 'Account Year',
    path: `/reports/account-year?account=${DEFAULT_ACCOUNT_ID}&year=2026`,
    name: CSV,
    ready: /Dec/,
  },
];

const CASES = [
  ...READING.map((place) => ({ ...place, failure: 'the read fails' as const })),
  ...[...READING, ...ON_SCREEN].map((place) => ({
    ...place,
    failure: 'the download is blocked' as const,
  })),
];

describe('a download that fails', () => {
  it.each(CASES)(
    '$failure: $place says so, and a second try works',
    async ({ failure, path, name, item, text = CSV_FAILED, ready }) => {
      const app = open(path);
      // The page has read everything it shows before the failure starts.
      await screen.findByText(NO_BACKUP);
      if (ready !== undefined) await screen.findAllByText(ready);
      await waitFor(() => {
        expect(screen.getByRole('button', { name })).toBeEnabled();
      });

      setFailure(app, failure);
      await press(app, name, item);
      expect(await screen.findByText(text)).toBeInTheDocument();
      expect(app.browser.files).toEqual([]);

      setFailure(app, null);
      await press(app, name, item);
      await waitFor(() => {
        expect(app.browser.files).toHaveLength(1);
      });
      expect(screen.getAllByText(text)).toHaveLength(1);
    },
  );

  it.each<[Failure, string, string]>([
    ['the read fails', SETTINGS, 'Download Backup now'],
    ['the download is blocked', SETTINGS, 'Download Backup now'],
    ['the read fails', '/overview', 'Back up now'],
    ['the download is blocked', '/overview', 'Back up now'],
  ])('%s on %s: "%s" does not count as a Backup', async (failure, path, name) => {
    const app = open(path);
    await screen.findByText(NO_BACKUP);
    setFailure(app, failure);
    await press(app, name);
    expect(await screen.findByText(BACKUP_FAILED)).toBeInTheDocument();
    expect(await screen.findByText(NO_BACKUP)).toBeInTheDocument();
    expect(screen.getByRole('button', { name })).toBeEnabled();
    const sql = `SELECT value FROM device_preferences WHERE key = 'lastBackupAt'`;
    expect(await app.query(sql)).toEqual([]);
  });
});

it('an empty ledger still gives a Full Ledger file, and says nothing', async () => {
  const app = open(SETTINGS, ONBOARDED);
  await press(app, 'Export Full Ledger CSV');
  await waitFor(() => {
    expect(app.browser.files).toEqual(['exospine_ledger_2026-12-12.csv']);
  });
  expect(document.querySelector('[data-sonner-toast]')).toBeNull();
});

describe('a failed Safety Backup', () => {
  // The Safety Backup reads every table; nothing else the restore does reads the Saved Titles.
  it.each([
    ['the export fails', /FROM saved_titles/],
    ['the download is blocked', null],
  ])('stops the restore and changes no saved data: %s', async (_, failReads) => {
    const app = open(SETTINGS);
    await app.user.click(await screen.findByRole('button', { name: 'Download Backup now' }));
    await waitFor(() => {
      expect(app.browser.files).toHaveLength(1);
    });
    const backup = (await app.browser.blobs[0]?.text()) ?? '';
    // The saved Entry differs from the chosen file, so a restore would show.
    const kept = async () => ({
      entries: await app.query('SELECT * FROM entries ORDER BY id'),
      books: await app.query('SELECT * FROM books ORDER BY id'),
      accounts: await app.query('SELECT * FROM accounts ORDER BY id'),
      settings: await app.query('SELECT * FROM synced_settings ORDER BY key'),
    });
    await app.query(`UPDATE entries SET title = 'Changed since' WHERE id = 'Sale'`);
    await app.query(`UPDATE accounts SET name = 'Renamed since'`);
    const before = await kept();
    expect(before.entries.map((row) => row.title)).toContain('Changed since');

    await app.user.upload(
      await screen.findByLabelText<HTMLInputElement>('Restore backup file'),
      new File([backup], 'backup.json', { type: 'application/json' }),
    );
    const dialog = await screen.findByRole('dialog');
    await app.user.type(within(dialog).getByLabelText(/Type RESTORE/i), 'RESTORE');
    app.control.failReads = failReads;
    app.browser.blocked = failReads === null;
    await app.user.click(within(dialog).getByRole('button', { name: 'Restore' }));

    expect(await screen.findByRole('alert')).toHaveTextContent(
      "Couldn't restore backup: the Safety Backup could not be made. Nothing was changed. Try again.",
    );
    // The reason of the database or the browser is not shown, in a toast either.
    expect(document.body).not.toHaveTextContent(/disk read failed|blocked by the browser/i);
    expect(screen.queryByText('Backup restored')).toBeNull();
    app.control.failReads = null;
    expect(await kept()).toEqual(before);
    expect(app.browser.files).toHaveLength(1);
  });
});
