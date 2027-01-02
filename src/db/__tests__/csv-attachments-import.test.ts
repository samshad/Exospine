/** A CSV with Attachments imported into a database that holds something already (M5.5 §7). */
import { type AccountId, type CivilDate, type MinorUnits } from '@/domain';
import { waitFor } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { createEntryStatement } from '../repositories/entries-repository';
import { accountStatement, testAccount } from '../testing/account-fixture';
import { binEntry } from '../testing/bin-fixture';
import { createFakeAttachmentDrive } from '../testing/fake-attachment-drive';
import {
  ACCOUNTS,
  cellOf,
  edited,
  fileOf,
  item,
  openCsvApp,
  receipt,
  skipDuplicates,
} from './csv-attachments-setup';
import { CHEQUING } from './csv-import-setup';
import { attachmentRows, entryRows } from './helpers/attachments';

const e1 = binEntry('e1', {
  accountId: CHEQUING,
  amount: 4567 as MinorUnits,
  occurredOn: '2026-12-03' as CivilDate,
});
const SEED = [...ACCOUNTS, createEntryStatement(e1), receipt('e1', 1), receipt('e1', 2)];

const stored = async (app: Awaited<ReturnType<typeof openCsvApp>>) => ({
  entries: await entryRows(app.client),
  attachments: await attachmentRows(app.client),
});

const newRow = { id: 'n1', account: 'Chequing', cell: cellOf(item('n1', 1), item('n1', 2)) };

describe('CSV import of Attachments into a database that has the Entry', () => {
  const other = cellOf(item('other', 1));

  it.each([
    ['our own export', (csv: string) => csv],
    [
      'a file that names other receipts',
      (csv: string) => edited(csv, 'e1', { attachments: other }),
    ],
  ])('adds nothing and changes nothing for %s', async (_, change) => {
    const app = await openCsvApp(SEED);
    const before = await stored(app);
    const plan = app.planOf(change(await app.exportAll()));
    await app.save(plan);

    expect(plan.counts).toMatchObject({ entriesToSave: 0, alreadyPresent: 1 });
    expect(await stored(app)).toEqual(before);
  });

  it('brings no receipt with a row skipped as a duplicate', async () => {
    const app = await openCsvApp(ACCOUNTS);
    await app.save(app.planOf(fileOf(newRow)));
    await waitFor(() => {
      expect(app.hooks.current.ctx.data?.existingEntryIds.has('n1')).toBe(true);
    });
    const before = await stored(app);
    const plan = skipDuplicates(app.planOf(fileOf({ ...newRow, id: '', cell: other })));
    expect(plan.counts).toMatchObject({ entriesToSave: 0, duplicatesSkipped: 1 });
    await app.save(plan);

    expect(before.attachments).toHaveLength(2);
    expect(await stored(app)).toEqual(before);
  });
});

describe('CSV import of new Entries with Attachments', () => {
  it('takes them to a Closed Account with their Entry', async () => {
    const closed = testAccount({ id: 'old' as AccountId, name: 'Old', isClosed: true });
    const app = await openCsvApp([accountStatement(closed)]);
    const plan = app.planOf(fileOf({ ...newRow, account: 'Old' }));
    await app.save(plan);

    expect(plan.counts).toMatchObject({ entriesToSave: 1, intoClosedAccounts: 1 });
    expect(await app.entry('n1')).toMatchObject({
      accountId: 'old',
      amount: 500,
      occurredOn: '2026-01-03',
    });
    expect(await app.shows('n1')).toEqual([item('n1', 1), item('n1', 2)]);
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('asks Google Drive for nothing', async () => {
    const drive = createFakeAttachmentDrive();
    const fetched = vi.spyOn(globalThis, 'fetch').mockResolvedValue(new Response());
    const app = await openCsvApp(SEED);
    app.database.attachmentDrive = () => Promise.resolve(drive);
    await app.save(app.planOf(fileOf(newRow)));

    expect(await app.shows('n1')).toEqual([item('n1', 1), item('n1', 2)]);
    expect(fetched).not.toHaveBeenCalled();
    expect(drive.calls).toEqual([]);

    // Both watchers see a request when there is one.
    await fetch('https://www.googleapis.com/drive/v3/files');
    await (await app.database.attachmentDrive()).folder();
    expect(fetched).toHaveBeenCalledTimes(1);
    expect(drive.calls).toEqual(['folder']);
  });

  it('adds nothing when the same import is sent twice', async () => {
    const app = await openCsvApp(SEED);
    const plan = app.planOf(fileOf(newRow));
    await app.save(plan);
    const once = await stored(app);
    // The spec says only that nothing is added, not how the second send ends.
    await app.save(plan).catch(() => undefined);

    expect(once.entries).toHaveLength(2);
    expect(once.attachments).toHaveLength(4);
    expect(await stored(app)).toEqual(once);
  });

  it('stores neither Entry nor receipt when one statement of it fails', async () => {
    const app = await openCsvApp(SEED);
    await app.client.transaction([
      {
        sql: `CREATE TRIGGER refuse_one BEFORE INSERT ON entry_attachments
          WHEN NEW.file_name = 'n1-2.pdf' BEGIN SELECT RAISE(ABORT, 'refused'); END`,
      },
    ]);
    const before = await stored(app);
    const plan = app.planOf(fileOf(newRow));
    await expect(app.save(plan)).rejects.toBeDefined();
    expect(await stored(app)).toEqual(before);

    await app.client.transaction([{ sql: 'DROP TRIGGER refuse_one' }]);
    await app.save(plan);
    expect(await app.shows('n1')).toEqual([item('n1', 1), item('n1', 2)]);
  });
});
