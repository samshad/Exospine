import {
  buildBackupSnapshot,
  computeBackupChecksum,
  queryKeys,
  saveKeys,
  type Statement,
  useHasAnyTaxFilings,
} from '@/db';
import { budgetStatement, testBudget } from '@/db/testing/budget-fixture';
import { bookSeed, categorySeed, entrySeed, testBook, testCategory, testEntry } from '@/db/testing';
import { wrapperFor } from '@/db/testing/query-wrapper';
import {
  BACKUP_FORMAT_VERSION,
  type BookId,
  type CategoryId,
  type CivilDate,
  type EntryId,
  MAX_BACKUP_BYTES,
  type MinorUnits,
  SYNCED_BACKUP_TABLES,
} from '@/domain';
import { QueryClient } from '@tanstack/react-query';
import { renderHook, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { useBookScopeStore } from '../state/book-scope-store';
import { controlledStart } from './helpers/controlled-start';
import { memoryStart, ONBOARDED, renderApp } from './helpers/render-app';
import { taxFiling } from './helpers/tax-filing-seed';

async function makeValidBackupJson(seed: readonly Statement[]): Promise<string> {
  const started = await memoryStart(seed)();
  if (started.kind !== 'ready') throw new Error('Failed to start memory DB for backup fixture');
  const envelope = await buildBackupSnapshot(started.database.client);
  return JSON.stringify(envelope);
}

const DINING = testCategory({ id: 'cat-dining' as CategoryId, name: 'Dining' });

const LEDGER_SEED: readonly Statement[] = [
  ...ONBOARDED,
  ...categorySeed([DINING]),
  ...entrySeed([
    testEntry({
      id: 'entry-1' as EntryId,
      title: 'Morning Coffee',
      categoryId: DINING.id,
      amount: 450 as MinorUnits,
      occurredOn: '2026-12-10' as CivilDate,
    }),
  ]),
];

function mockStoragePersistence(initialPersisted: boolean, grantOnRequest = true) {
  const persisted = vi.fn(() => Promise.resolve(initialPersisted));
  const persist = vi.fn(() => Promise.resolve(grantOnRequest));
  Object.defineProperty(navigator, 'storage', {
    configurable: true,
    value: { persisted, persist },
  });
  return { persisted, persist };
}

const SAFETY_CHOICE = 'Download a Safety Backup of my current data first';

/** Records each file the app downloads, by name. */
function recordDownloads(): string[] {
  const filenames: string[] = [];
  vi.spyOn(URL, 'createObjectURL').mockReturnValue('blob:mock-url');
  vi.spyOn(URL, 'revokeObjectURL').mockImplementation(() => undefined);
  vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(function (
    this: HTMLAnchorElement,
  ) {
    filenames.push(this.download);
  });
  return filenames;
}

/** Chooses an empty Backup file on the open page and returns its confirmation dialog. */
async function chooseEmptyBackup(user: ReturnType<typeof userEvent.setup>): Promise<HTMLElement> {
  const json = await makeValidBackupJson(ONBOARDED);
  await user.upload(
    await screen.findByLabelText<HTMLInputElement>('Restore backup file'),
    new File([json], 'empty.json', { type: 'application/json' }),
  );
  return screen.findByRole('dialog');
}

async function confirmRestore(user: ReturnType<typeof userEvent.setup>, dialog: HTMLElement) {
  await user.type(within(dialog).getByLabelText(/Type RESTORE/i), 'RESTORE');
  await user.click(within(dialog).getByRole('button', { name: 'Restore' }));
}

describe('Data & Backup page (/settings/data-backup)', () => {
  beforeEach(() => {
    vi.setSystemTime(new Date('2026-12-14T12:00:00Z'));
  });

  afterEach(() => {
    vi.restoreAllMocks();
    vi.useRealTimers();
  });

  it('shows the stored-only-in-this-browser line at the top of Data & Backup', async () => {
    mockStoragePersistence(true);
    renderApp({ path: '/settings/data-backup', seed: LEDGER_SEED });

    const line = await screen.findByText(
      'Your data is stored only in this browser. Download a Backup regularly to keep a copy.',
    );
    const heading = screen.getByRole('heading', { name: 'Data & Backup' });
    expect(heading.compareDocumentPosition(line) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    const download = screen.getByRole('button', { name: /Download Backup/ });
    expect(line.compareDocumentPosition(download) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
  });

  it('shows persistence warning banner when unprotected and requests protection on click', async () => {
    const user = userEvent.setup();
    const { persist } = mockStoragePersistence(false, true);

    renderApp({ path: '/settings/data-backup', seed: LEDGER_SEED });

    expect(
      await screen.findByText(
        'Your browser may clear local data when space is low. Download a Backup regularly.',
      ),
    ).toBeInTheDocument();

    persist.mockClear();
    await user.click(screen.getByRole('button', { name: 'Request protection' }));

    await waitFor(() => {
      expect(persist).toHaveBeenCalledTimes(1);
    });
    await waitFor(() => {
      expect(
        screen.queryByText(
          'Your browser may clear local data when space is low. Download a Backup regularly.',
        ),
      ).not.toBeInTheDocument();
    });
  });

  it('downloads a dated ADR 0023 v1 JSON Backup when clicking Download Backup now', async () => {
    const user = userEvent.setup();
    const downloads: { filename: string; text: string }[] = [];
    const blobs: Blob[] = [];
    vi.spyOn(URL, 'createObjectURL').mockImplementation((obj: Blob | MediaSource) => {
      if (obj instanceof Blob) blobs.push(obj);
      return 'blob:mock-url';
    });
    vi.spyOn(URL, 'revokeObjectURL').mockImplementation(() => undefined);
    vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(function (
      this: HTMLAnchorElement,
    ) {
      const blob = blobs.at(-1);
      if (blob) {
        void blob.text().then((text) => {
          downloads.push({ filename: this.download, text });
        });
      }
    });

    renderApp({
      path: '/settings/data-backup',
      seed: [...LEDGER_SEED, budgetStatement(testBudget({ name: 'Backed-up budget' }))],
    });

    await user.click(await screen.findByRole('button', { name: 'Download Backup now' }));

    await waitFor(() => {
      expect(downloads).toHaveLength(1);
    });
    const [downloaded] = downloads;
    expect(downloaded).toBeDefined();
    if (!downloaded) return;
    expect(downloaded.filename).toBe('exospine-backup-2026-12-14.json');
    const parsed = JSON.parse(downloaded.text) as {
      formatVersion: number;
      checksum: string;
      data: { entries: { title: string }[]; budgets: { name: string }[] };
    };
    expect(parsed.formatVersion).toBe(1);
    expect(parsed.checksum).toMatch(/^[0-9a-f]{64}$/);
    expect(parsed.data.entries.some((e) => e.title === 'Morning Coffee')).toBe(true);
    expect(parsed.data.budgets.map((b) => b.name)).toEqual(['Backed-up budget']);
  });

  it('validates backup files before opening confirmation dialog', async () => {
    const user = userEvent.setup();
    renderApp({ path: '/settings/data-backup', seed: LEDGER_SEED });

    const input = await screen.findByLabelText<HTMLInputElement>('Restore backup file');

    // 1. Invalid JSON -> "Unsupported file"
    await user.upload(input, new File(['not-json'], 'bad.json', { type: 'application/json' }));
    expect(await screen.findByRole('alert')).toHaveTextContent('Unsupported file');
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();

    // 2. Checksum mismatch -> "Couldn't restore backup: file integrity check failed"
    const emptyData = Object.fromEntries(SYNCED_BACKUP_TABLES.map((t) => [t, []]));
    const badChecksumEnvelope = {
      formatVersion: BACKUP_FORMAT_VERSION,
      migrations: ['0100-core'],
      exportedAt: 1700000000000,
      appVersion: '0.1.0',
      checksum: '0'.repeat(64),
      data: emptyData,
    };
    await user.upload(
      input,
      new File([JSON.stringify(badChecksumEnvelope)], 'corrupt.json', {
        type: 'application/json',
      }),
    );
    expect(await screen.findByRole('alert')).toHaveTextContent(
      "Couldn't restore backup: file integrity check failed",
    );
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();

    // 3. Newer formatVersion -> "Couldn't restore backup: backup was created by a newer version of Exospine"
    const newerEnvelope = {
      ...badChecksumEnvelope,
      formatVersion: 99,
      checksum: await computeBackupChecksum(emptyData),
    };
    await user.upload(
      input,
      new File([JSON.stringify(newerEnvelope)], 'newer.json', { type: 'application/json' }),
    );
    expect(await screen.findByRole('alert')).toHaveTextContent(
      "Couldn't restore backup: backup was created by a newer version of Exospine",
    );
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();

    // 4. > 100 MB file -> "Couldn't restore backup: file is larger than 100 MB"
    const oversized = new File(['{}'], 'huge.json', { type: 'application/json' });
    Object.defineProperty(oversized, 'size', { value: MAX_BACKUP_BYTES + 1 });
    await user.upload(input, oversized);
    expect(await screen.findByRole('alert')).toHaveTextContent(
      "Couldn't restore backup: file is larger than 100 MB",
    );
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
  });

  it('says a Backup file could not be read, and reads the same file chosen again (#700)', async () => {
    const user = userEvent.setup();
    renderApp({ path: '/settings/data-backup', seed: LEDGER_SEED });
    const file = new File([await makeValidBackupJson(ONBOARDED)], 'usb.json', {
      type: 'application/json',
    });
    vi.spyOn(file, 'text').mockRejectedValueOnce(new DOMException('gone', 'NotReadableError'));
    const input = await screen.findByLabelText<HTMLInputElement>('Restore backup file');

    await user.upload(input, file);

    expect(
      await within(screen.getByRole('main')).findByText(
        "Couldn't restore backup: the file could not be read. Choose it again.",
      ),
    ).toBeVisible();
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();

    await user.upload(input, file);
    expect(await screen.findByRole('dialog')).toBeInTheDocument();
  });

  it('requires typed RESTORE, honors Safety Backup abort-on-failure, and resets cache and Book switcher on success', async () => {
    const user = userEvent.setup();
    const bizBook = testBook({ id: 'book-biz' as BookId, name: 'Studio' });
    const seedWithBook: readonly Statement[] = [...LEDGER_SEED, ...bookSeed([bizBook])];

    const validBackupJson = await makeValidBackupJson([
      ...ONBOARDED,
      ...categorySeed([DINING]),
      ...entrySeed([
        testEntry({
          id: 'entry-restored' as EntryId,
          title: 'Restored Lunch',
          categoryId: DINING.id,
          amount: 1200 as MinorUnits,
          occurredOn: '2026-12-12' as CivilDate,
        }),
      ]),
    ]);

    useBookScopeStore.getState().setScope({ kind: 'one', bookId: bizBook.id });

    // First test: Safety Backup download fails -> Restore aborts untouched
    vi.spyOn(URL, 'createObjectURL').mockImplementation(() => {
      throw new Error('Download blocked');
    });

    renderApp({ path: '/settings/data-backup', seed: seedWithBook });

    const input = await screen.findByLabelText<HTMLInputElement>('Restore backup file');
    await user.upload(
      input,
      new File([validBackupJson], 'backup.json', { type: 'application/json' }),
    );

    const dialog = await screen.findByRole('dialog');
    const safetyCheckbox = within(dialog).getByRole('checkbox', {
      name: 'Download a Safety Backup of my current data first',
    });
    expect(safetyCheckbox).toBeChecked();

    const restoreBtn = within(dialog).getByRole('button', { name: 'Restore' });
    expect(restoreBtn).toBeDisabled();

    await user.type(within(dialog).getByLabelText(/Type RESTORE/i), 'RESTORE');
    expect(restoreBtn).toBeEnabled();
    await user.click(restoreBtn);

    expect(await screen.findByRole('alert')).toHaveTextContent(
      "Couldn't restore backup: the Safety Backup could not be made. Nothing was changed. Try again.",
    );

    // Second test: Safety Backup succeeds -> Restore completes, resets Book switcher & query cache
    vi.restoreAllMocks();
    const downloads: { filename: string; text: string }[] = [];
    const blobs: Blob[] = [];
    vi.spyOn(URL, 'createObjectURL').mockImplementation((obj: Blob | MediaSource) => {
      if (obj instanceof Blob) blobs.push(obj);
      return 'blob:mock-url';
    });
    vi.spyOn(URL, 'revokeObjectURL').mockImplementation(() => undefined);
    vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(function (
      this: HTMLAnchorElement,
    ) {
      const blob = blobs.at(-1);
      if (blob) {
        void blob.text().then((text) => {
          downloads.push({ filename: this.download, text });
        });
      }
    });

    await user.upload(
      input,
      new File([validBackupJson], 'backup.json', { type: 'application/json' }),
    );
    const dialog2 = await screen.findByRole('dialog');
    await user.type(within(dialog2).getByLabelText(/Type RESTORE/i), 'RESTORE');
    await user.click(within(dialog2).getByRole('button', { name: 'Restore' }));

    expect((await screen.findAllByText('Backup restored')).length).toBeGreaterThanOrEqual(1);
    expect(downloads.some((d) => d.filename === 'exospine-safety-backup-2026-12-14.json')).toBe(
      true,
    );
    expect(useBookScopeStore.getState().scope).toEqual({ kind: 'all' });

    // CSV cards remain intact
    expect(screen.getByRole('button', { name: 'Export Full Ledger CSV' })).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Import CSV' })).toHaveAttribute(
      'href',
      '/settings/data-backup/import',
    );

    // Query cache reset: navigating to /entries shows restored data, not old Morning Coffee
    await user.click(screen.getByRole('link', { name: 'Entries' }));
    expect(await screen.findByText('Restored Lunch')).toBeInTheDocument();
    expect(screen.queryByText('Morning Coffee')).not.toBeInTheDocument();
  });

  it('auto-skips Safety Backup when ledger has 0 entries', async () => {
    const user = userEvent.setup();
    const emptyBackupJson = await makeValidBackupJson(ONBOARDED);

    const createObjectUrlSpy = vi.spyOn(URL, 'createObjectURL');
    renderApp({ path: '/settings/data-backup', seed: ONBOARDED });

    const input = await screen.findByLabelText<HTMLInputElement>('Restore backup file');
    await user.upload(
      input,
      new File([emptyBackupJson], 'empty.json', { type: 'application/json' }),
    );

    const dialog = await screen.findByRole('dialog');
    expect(
      within(dialog).queryByRole('checkbox', {
        name: 'Download a Safety Backup of my current data first',
      }),
    ).not.toBeInTheDocument();

    await user.type(within(dialog).getByLabelText(/Type RESTORE/i), 'RESTORE');
    await user.click(within(dialog).getByRole('button', { name: 'Restore' }));

    expect((await screen.findAllByText('Backup restored')).length).toBeGreaterThanOrEqual(1);
    expect(createObjectUrlSpy).not.toHaveBeenCalled();
  });

  it('offers and makes a Safety Backup with a Tax Filing and no Entry', async () => {
    const user = userEvent.setup();
    const downloads = recordDownloads();
    renderApp({ path: '/settings/data-backup', seed: [...ONBOARDED, taxFiling('q3')] });

    const dialog = await chooseEmptyBackup(user);
    expect(await within(dialog).findByRole('checkbox', { name: SAFETY_CHOICE })).toBeChecked();
    await confirmRestore(user, dialog);

    expect((await screen.findAllByText('Backup restored')).length).toBeGreaterThanOrEqual(1);
    expect(downloads).toEqual(['exospine-safety-backup-2026-12-14.json']);
  });

  it('still makes the Safety Backup while the filings read is pending and no choice shows', async () => {
    const user = userEvent.setup();
    const downloads = recordDownloads();
    const { start, control } = controlledStart([...ONBOARDED, taxFiling('q3')]);
    let release: () => void = () => undefined;
    const until = new Promise<void>((resolve) => {
      release = resolve;
    });
    control.holdReads = { match: /EXISTS\(SELECT 1 FROM tax_filings/, until };
    renderApp({ path: '/settings/data-backup', start });

    const dialog = await chooseEmptyBackup(user);
    expect(within(dialog).queryByRole('checkbox')).not.toBeInTheDocument();
    await confirmRestore(user, dialog);
    release();

    expect((await screen.findAllByText('Backup restored')).length).toBeGreaterThanOrEqual(1);
    expect(downloads).toEqual(['exospine-safety-backup-2026-12-14.json']);
  });

  it('makes no Safety Backup when the choice is turned off', async () => {
    const user = userEvent.setup();
    const downloads = recordDownloads();
    renderApp({ path: '/settings/data-backup', seed: [...ONBOARDED, taxFiling('q3')] });

    const dialog = await chooseEmptyBackup(user);
    await user.click(await within(dialog).findByRole('checkbox', { name: SAFETY_CHOICE }));
    await confirmRestore(user, dialog);

    expect((await screen.findAllByText('Backup restored')).length).toBeGreaterThanOrEqual(1);
    expect(downloads).toEqual([]);
  });
});

describe('useHasAnyTaxFilings', () => {
  it('learns of a new filing when the filings are refreshed', async () => {
    const started = await memoryStart()();
    if (started.kind !== 'ready') throw new Error('database did not start');
    const { database } = started;
    const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    const { result } = renderHook(() => useHasAnyTaxFilings(), {
      wrapper: wrapperFor(database, queryClient),
    });
    await waitFor(() => {
      expect(result.current.data).toBe(false);
    });

    await database.tracker.write(saveKeys.backupRestore, [taxFiling('q3')]);
    await queryClient.invalidateQueries({ queryKey: queryKeys.taxFilings });

    await waitFor(() => {
      expect(result.current.data).toBe(true);
    });
  });
});
