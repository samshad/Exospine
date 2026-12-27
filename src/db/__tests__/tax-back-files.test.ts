/// <reference types="node" />
/** Old files and an old database have no filing link; a new Backup carries it (#706). */
// @vitest-environment node
import { readFileSync } from 'node:fs';
import { join } from 'node:path';

import { buildDeleteBundle, type EntryId, utcMillis } from '@/domain';
import { describe, expect, it } from 'vitest';

import type { ReadClient } from '../client/db-client';
import { getEntry } from '../repositories/entries-repository';
import {
  deleteBundleStatements,
  listAllBinItems,
} from '../repositories/recently-deleted-repository';
import { planRestoreItem } from '../repositories/recently-deleted-restore';
import { migrate } from '../schema/migrate';
import { buildBackupSnapshot } from '../snapshot/export-snapshot';
import { restoreBackupSnapshot } from '../snapshot/restore-snapshot';
import { openBinDatabase, writeBin } from '../testing/bin-fixture';
import { createMemoryClient } from '../testing/memory-client';
import { columns, openTax, pay, payment } from './tax-back-setup';

const FIXTURES = join(__dirname, 'fixtures', 'format-1');
const links = (client: ReadClient) =>
  client.query<{ link: string | null }>('SELECT DISTINCT tax_filing_id AS link FROM entries');

describe.each(['0.1.23', '0.1.24'])('the %s samples', (version) => {
  it('restores its Backup, and its old Recently Deleted item, with no filing link', async () => {
    const rawText = readFileSync(join(FIXTURES, version, 'backup.json'), 'utf8');
    expect(rawText).not.toMatch(/tax_filing_id|taxFilingId/);
    const database = await openBinDatabase();
    expect(await restoreBackupSnapshot(database, { rawText })).toMatchObject({ ok: true });
    expect(await links(database.client)).toEqual([{ link: null }]);

    const [item] = await listAllBinItems(database.client);
    if (item?.payload.type !== 'entry') throw new Error('no binned Entry in the sample');
    expect(item.payload.entry.taxFilingId).toBeNull();
    const plan = await planRestoreItem(database.client, item.id, utcMillis(Date.now()));
    expect(plan.outcome).toEqual({ kind: 'restored' });
    await writeBin(database, plan.statements);
    const back = await getEntry(database.client, item.payload.entry.id);
    expect(back).toMatchObject({ taxFilingId: null });
  });

  it('migrates its database: every old row is as it was, and reads null', async () => {
    const image = new Uint8Array(readFileSync(join(FIXTURES, version, 'database.sqlite3')));
    const client = await createMemoryClient(image);
    const rows = () => client.query('SELECT * FROM entries ORDER BY id');
    const before = await rows();
    expect(before.length).toBeGreaterThan(0);
    expect(Object.keys(before[0] ?? {})).not.toContain('tax_filing_id');
    expect((await migrate(client)).ok).toBe(true);
    expect(await rows()).toEqual(
      before.map((row) => ({
        ...row,
        goal_takes_out: 0,
        loan_interest_amount: null,
        tax_filing_id: null,
      })),
    );
    const read = await Promise.all(before.map((row) => getEntry(client, row.id as EntryId)));
    expect(read.every((entry) => entry?.taxFilingId === null)).toBe(true);
    await client.close();
  });
});

describe('a new Backup there and back', () => {
  it('keeps the link of a live payment and of a deleted one', async () => {
    const { database } = await openTax();
    await pay(database);
    const gone = payment({ id: 'gone' as ReturnType<typeof payment>['id'] });
    await pay(database, gone);
    const bundle = buildDeleteBundle(
      [{ type: 'entry', entry: gone, categoryName: null }],
      utcMillis(Date.now()),
      'g',
    );
    await writeBin(database, deleteBundleStatements(bundle));
    const before = await columns(database);
    const rawText = JSON.stringify(await buildBackupSnapshot(database.client));

    const other = await openBinDatabase();
    expect(await restoreBackupSnapshot(other, { rawText })).toMatchObject({ ok: true });
    expect(await columns(other)).toEqual(before);
    const plan = await planRestoreItem(other.client, `g:gone`, utcMillis(Date.now()));
    await writeBin(other, plan.statements);
    expect(await getEntry(other.client, gone.id)).toMatchObject({
      kind: 'tax-settlement',
      amount: 12000,
      taxFilingId: 'filing-q1',
    });
  });
});
