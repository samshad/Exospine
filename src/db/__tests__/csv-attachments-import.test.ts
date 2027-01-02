/** A CSV with Attachments imported into a database that holds something already (M5.5 §7). */
import { type AccountId, type CivilDate, type MinorUnits } from '@/domain';
import { waitFor } from '@testing-library/react';
import { describe, expect, it } from 'vitest';

import { createEntryStatement } from '../repositories/entries-repository';
import { accountStatement, testAccount } from '../testing/account-fixture';
import { binEntry } from '../testing/bin-fixture';
import { testTransfer } from '../testing/entry-fixture';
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
import { CHEQUING, SAVINGS } from './csv-import-setup';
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

describe('CSV import of an Entry deleted here', () => {
  it('shows its old receipts once each, and adds the one only the file has', async () => {
    const app = await openCsvApp(SEED);
    const before = await attachmentRows(app.client);
    const csv = edited(await app.exportAll(), 'e1', {
      attachments: cellOf(item('e1', 1), item('e1', 2), item('e1', 3)),
    });
    await app.hooks.current.deleteEntry.mutateAsync({ entry: e1, categoryName: null });
    await app.forgets('e1');
    await app.save(app.planOf(csv));

    expect(await app.entry('e1')).toMatchObject({
      accountId: CHEQUING,
      amount: 4567,
      occurredOn: '2026-12-03',
    });
    expect(await app.shows('e1')).toEqual([item('e1', 1), item('e1', 2), item('e1', 3)]);
    const after = await attachmentRows(app.client);
    expect(after).toHaveLength(3);
    expect(after).toEqual(expect.arrayContaining(before));
  });

  it('stops at 50 when 49 are hidden and the file holds 2 new ones', async () => {
    const hidden = Array.from({ length: 49 }, (_, i) => receipt('e1', i + 1));
    const app = await openCsvApp([...ACCOUNTS, createEntryStatement(e1), ...hidden]);
    const before = await attachmentRows(app.client);
    const csv = edited(await app.exportAll(), 'e1', {
      attachments: cellOf(item('e1', 50), item('e1', 51)),
    });
    await app.hooks.current.deleteEntry.mutateAsync({ entry: e1, categoryName: null });
    await app.forgets('e1');
    await app.save(app.planOf(csv));

    const shown = await app.shows('e1');
    expect(shown).toHaveLength(50);
    expect([item('e1', 50), item('e1', 51)]).toContainEqual(shown[49]);
    expect(await attachmentRows(app.client)).toEqual(expect.arrayContaining(before));
  });

  it('keeps all of a Transfer whose halves hold 50 each', async () => {
    const halves = testTransfer('t', CHEQUING, SAVINGS, { amount: 5000 as MinorUnits });
    const fifty = (id: string) => Array.from({ length: 50 }, (_, i) => receipt(id, i + 1));
    const app = await openCsvApp([
      ...ACCOUNTS,
      ...halves.map(createEntryStatement),
      ...fifty('t-out'),
      ...fifty('t-in'),
    ]);
    const before = await attachmentRows(app.client);
    const csv = await app.exportAll();
    await app.hooks.current.deleteTransfer.mutateAsync({
      halves,
      fromName: 'Chequing',
      toName: 'Savings',
    });
    await app.forgets('t-out', 't-in');
    await app.save(app.planOf(csv));

    for (const id of ['t-out', 't-in']) {
      expect(await app.entry(id)).toMatchObject({ amount: 5000, transferGroup: 't' });
      expect(await app.shows(id)).toEqual(Array.from({ length: 50 }, (_, i) => item(id, i + 1)));
    }
    expect(await attachmentRows(app.client)).toEqual(before);
  });
});

describe('CSV import of new Entries with Attachments', () => {
  it('takes them to a Closed Account with their Entry', async () => {
    const closed = testAccount({ id: 'old' as AccountId, name: 'Old', isClosed: true });
    const app = await openCsvApp([accountStatement(closed)]);
    const plan = app.planOf(fileOf({ ...newRow, account: 'Old' }));
    await app.save(plan);

    expect(plan.counts).toMatchObject({ entriesToSave: 1, intoClosedAccounts: 1 });
    expect(await app.entry('n1')).toMatchObject({ accountId: 'old', amount: 500 });
    expect(await app.shows('n1')).toEqual([item('n1', 1), item('n1', 2)]);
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
