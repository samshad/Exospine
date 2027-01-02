/// <reference types="node" />
// @vitest-environment node
import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';

import { type CivilDate, type MinorUnits, utcMillis } from '@/domain';
import { describe, expect, it } from 'vitest';

import { listAllBinItems } from '../repositories/recently-deleted-repository';
import { restoreStatements } from '../repositories/recently-deleted-restore';
import { clearThisDevice } from '../snapshot/clear-device';
import { restoreBackupSnapshot } from '../snapshot/restore-snapshot';
import { binEntry, binned } from '../testing/bin-fixture';
import {
  deviceWithReceipts,
  editedBackup,
  held,
  otherDevice,
  write,
} from './attachments-backup-setup';
import { openReadyDatabase } from './snapshot-backup-restore-setup';

const ROOT = join(__dirname, 'fixtures', 'format-1');

interface SampleEntry {
  readonly id: string;
  readonly amount: number;
  readonly account_id: string;
  readonly occurred_on: string;
}

const money = (rows: readonly SampleEntry[]) =>
  rows
    .map((row) => [row.id, row.amount, row.account_id, row.occurred_on])
    .sort((a, b) => String(a[0]).localeCompare(String(b[0])));

const olderSamples = readdirSync(ROOT, { withFileTypes: true })
  .filter((folder) => folder.isDirectory())
  .map((folder) => {
    const rawText = readFileSync(join(ROOT, folder.name, 'backup.json'), 'utf8');
    const { data } = JSON.parse(rawText) as {
      data: { entries: SampleEntry[]; entry_attachments?: unknown };
    };
    return { version: folder.name, rawText, data };
  })
  .filter((sample) => sample.data.entry_attachments === undefined);

describe('a Backup made before Attachments existed', () => {
  it('has stored samples to restore', () => {
    expect(olderSamples.map((sample) => sample.version)).toEqual(
      expect.arrayContaining(['0.1.0', '0.1.23']),
    );
  });

  it.each(olderSamples)(
    'from $version restores exactly its Entries and no Attachments',
    async ({ rawText, data }) => {
      const device = await otherDevice();

      const result = await restoreBackupSnapshot(device, { rawText });

      expect(result).toMatchObject({ ok: true });
      const after = await held(device);
      expect(data.entries.length).toBeGreaterThan(0);
      expect(money(after.entries as unknown as SampleEntry[])).toEqual(money(data.entries));
      expect(after.attachments).toEqual([]);
    },
  );

  it('lets an item in Recently Deleted be restored with its amount, Account and date', async () => {
    const source = await otherDevice();
    await binned(
      source,
      binEntry('e-binned', {
        amount: 7654 as MinorUnits,
        occurredOn: '2026-10-09' as CivilDate,
      }),
    );
    const rawText = await editedBackup(source, (data) => delete data.entry_attachments);
    const device = await openReadyDatabase();
    expect(await restoreBackupSnapshot(device, { rawText })).toMatchObject({ ok: true });
    expect((await held(device)).entries.map((row) => row.id)).toEqual(['e-old']);

    const [item] = await listAllBinItems(device.client);
    if (!item) throw new Error('nothing in Recently Deleted');
    await write(device, restoreStatements(item, utcMillis(6000)));

    expect(money((await held(device)).entries as unknown as SampleEntry[])).toEqual([
      ['e-binned', 7654, 'default', '2026-10-09'],
      ['e-old', 900, 'default', '2026-12-12'],
    ]);
    expect(await listAllBinItems(device.client)).toEqual([]);
  });
});

describe('Clear This Device', () => {
  it('empties the Attachments, those without an Entry too', async () => {
    const device = await deviceWithReceipts();
    expect((await held(device)).attachments.map((row) => row.id)).toEqual([
      'at-hidden',
      'at-in',
      'at-out',
      'at-shop',
    ]);

    await clearThisDevice(device.tracker);

    expect(await held(device)).toEqual({ entries: [], attachments: [] });
  });
});
