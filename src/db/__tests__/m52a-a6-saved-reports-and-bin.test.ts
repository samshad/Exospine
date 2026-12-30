// @vitest-environment node
import {
  type AccountId,
  buildDeleteBundle,
  CUSTOM_REPORT_STATE_VERSION,
  DEFAULT_VIEW_SETTINGS,
  EMPTY_REPORT_FILTER,
  type RecentlyDeletedItem,
  type SavedReport,
  type SavedReportId,
  utcMillis,
} from '@/domain';
import { afterEach, describe, expect, it } from 'vitest';

import type { DbClient } from '../client/db-client';
import { purgeAccountBinStatements } from '../repositories/account-delete-repository';
import {
  applyRetentionStatements,
  deleteForeverStatements,
  emptyAllStatements,
  restoreItemsStatements,
  restoreStatements,
} from '../repositories/recently-deleted-restore';
import {
  dropItemStatements,
  insertItemStatement,
} from '../repositories/recently-deleted-statements';
import {
  createSavedReportStatements,
  listSavedReports,
} from '../repositories/saved-reports-repository';
import { migrate } from '../schema/migrate';
import { createMemoryClient } from '../testing/memory-client';
import { binEntry } from '../testing/bin-fixture';

let client: DbClient;
afterEach(async () => {
  await client.close();
});

const open = async () => {
  client = await createMemoryClient();
  await migrate(client);
};

const now = (n: number) => utcMillis(n);

const makeReport = (id: string): SavedReport => ({
  id: id as SavedReportId,
  name: id,
  state: {
    version: CUSTOM_REPORT_STATE_VERSION,
    filter: EMPTY_REPORT_FILTER,
    view: DEFAULT_VIEW_SETTINGS,
  },
  sortOrder: 0,
  createdAt: now(1),
  updatedAt: now(1),
});

const makeBinItem = (groupId: string, entryId: string, deletedAt = 100): RecentlyDeletedItem => {
  const entry = binEntry(entryId, { accountId: 'acc-1' as AccountId });
  const bundle = buildDeleteBundle(
    [{ type: 'entry', entry, categoryName: null }],
    now(deletedAt),
    groupId,
  );
  const item = bundle.items[0];
  if (item === undefined) throw new Error('fixture');
  return item;
};

const binMarkers = (id: string) =>
  client.query<{ row_id: string; deleted_at: number }>(
    `SELECT row_id, deleted_at FROM delete_markers
     WHERE table_name = 'recently_deleted' AND row_id = ? ORDER BY deleted_at`,
    [id],
  );

describe('A6 mend 1 — Saved Reports sort_order below lowest without restamping others', () => {
  it('assigns decreasing sort_order (0, -1, -2) and leaves existing updated_at untouched', async () => {
    await open();
    await client.transaction(createSavedReportStatements(makeReport('r1'), now(1_000)));
    await client.transaction(createSavedReportStatements(makeReport('r2'), now(2_000)));
    await client.transaction(createSavedReportStatements(makeReport('r3'), now(3_000)));

    const list = await listSavedReports(client);
    expect(list.map((r) => ({ id: r.id, sortOrder: r.sortOrder, updatedAt: r.updatedAt }))).toEqual(
      [
        { id: 'r3', sortOrder: -2, updatedAt: 3_000 },
        { id: 'r2', sortOrder: -1, updatedAt: 2_000 },
        { id: 'r1', sortOrder: 0, updatedAt: 1_000 },
      ],
    );
  });
});

describe('A6 mend 2 — Bin marker guard across drop, account delete, and restore paths', () => {
  it('dropItemStatements writes marker BEFORE removing item and writes nothing when already gone', async () => {
    await open();
    const item = makeBinItem('bin-1', 'e1');
    await client.transaction([insertItemStatement(item)]);

    const stmts = dropItemStatements(item, now(500));
    const markerIdx = stmts.findIndex((s) => s.sql.includes('delete_markers'));
    const deleteIdx = stmts.findIndex((s) => s.sql.includes('DELETE FROM recently_deleted'));
    expect(markerIdx).toBeGreaterThanOrEqual(0);
    expect(deleteIdx).toBeGreaterThan(markerIdx);

    await client.transaction(stmts);
    expect(await binMarkers(item.id)).toEqual([{ row_id: item.id, deleted_at: 500 }]);

    // Re-running / racing after item is already gone writes NO spurious marker.
    await client.transaction(dropItemStatements(item, now(999)));
    expect(await binMarkers(item.id)).toEqual([{ row_id: item.id, deleted_at: 500 }]);
  });

  it('deleteForever, emptyAll, and applyRetention write no spurious marker once item is gone', async () => {
    await open();
    const a = makeBinItem('bin-a', 'ea');
    const b = makeBinItem('bin-b', 'eb');
    const c = makeBinItem('bin-c', 'ec');
    await client.transaction([
      insertItemStatement(a),
      insertItemStatement(b),
      insertItemStatement(c),
    ]);

    await client.transaction(deleteForeverStatements(a, now(5_000)));
    await client.transaction(deleteForeverStatements(a, now(9_000)));
    expect(await binMarkers(a.id)).toEqual([{ row_id: a.id, deleted_at: 5_000 }]);

    await client.transaction(emptyAllStatements([b], now(5_100)));
    await client.transaction(emptyAllStatements([b], now(9_100)));
    expect(await binMarkers(b.id)).toEqual([{ row_id: b.id, deleted_at: 5_100 }]);

    await client.transaction(applyRetentionStatements(7, [c], [], now(5_200)));
    await client.transaction(applyRetentionStatements(7, [c], [], now(9_200)));
    expect(await binMarkers(c.id)).toEqual([{ row_id: c.id, deleted_at: 5_200 }]);
  });

  it('purgeAccountBinStatements writes marker before deleting and writes none when item is already gone', async () => {
    await open();
    const item = makeBinItem('bin-acc', 'e-acc');
    await client.transaction([insertItemStatement(item)]);

    const first = purgeAccountBinStatements('acc-1' as AccountId, [item], now(5_300));
    const markerIdx = first.findIndex(
      (s) => s.sql.includes('delete_markers') && (s.params?.includes(item.id) ?? false),
    );
    const deleteIdx = first.findIndex((s) => s.sql.includes('DELETE FROM recently_deleted'));
    expect(markerIdx).toBeGreaterThanOrEqual(0);
    expect(deleteIdx).toBeGreaterThan(markerIdx);

    await client.transaction(first);
    expect(await binMarkers(item.id)).toEqual([{ row_id: item.id, deleted_at: 5_300 }]);

    // Racing second purge writes no second marker.
    await client.transaction(purgeAccountBinStatements('acc-1' as AccountId, [item], now(9_300)));
    expect(await binMarkers(item.id)).toEqual([{ row_id: item.id, deleted_at: 5_300 }]);
  });

  it('restoreStatements and restoreItemsStatements write marker before deleting and none when already gone', async () => {
    await open();
    const one = makeBinItem('bin-r1', 'er1');
    const two = makeBinItem('bin-r2', 'er2');
    await client.transaction([insertItemStatement(one), insertItemStatement(two)]);

    const r1 = restoreStatements(one, now(5_400));
    const m1 = r1.findIndex((s) => s.sql.includes('delete_markers'));
    const d1 = r1.findIndex((s) => s.sql.includes('DELETE FROM recently_deleted'));
    expect(m1).toBeGreaterThanOrEqual(0);
    expect(d1).toBeGreaterThan(m1);

    await client.transaction(r1);
    expect(await binMarkers(one.id)).toEqual([{ row_id: one.id, deleted_at: 5_400 }]);
    await client.transaction(restoreStatements(one, now(9_400)));
    expect(await binMarkers(one.id)).toEqual([{ row_id: one.id, deleted_at: 5_400 }]);

    const r2 = restoreItemsStatements([two], now(5_500));
    await client.transaction(r2);
    expect(await binMarkers(two.id)).toEqual([{ row_id: two.id, deleted_at: 5_500 }]);
    await client.transaction(restoreItemsStatements([two], now(9_500)));
    expect(await binMarkers(two.id)).toEqual([{ row_id: two.id, deleted_at: 5_500 }]);
  });
});
