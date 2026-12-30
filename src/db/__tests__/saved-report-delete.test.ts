// @vitest-environment node
import {
  CUSTOM_REPORT_STATE_VERSION,
  type CustomReportState,
  DEFAULT_VIEW_SETTINGS,
  EMPTY_REPORT_FILTER,
  type EntryId,
  type SavedReport,
  type SavedReportId,
  utcMillis,
} from '@/domain';
import { afterEach, describe, expect, it } from 'vitest';

import type { DbClient } from '../client/db-client';
import { createEntryStatement, getEntry } from '../repositories/entries-repository';
import { getUndoItem, restoreStatements } from '../repositories/recently-deleted-restore';
import { getBinItem, listAllBinItems } from '../repositories/recently-deleted-repository';
import {
  deleteSavedReportStatements,
  planDeleteSavedReport,
  undoDeleteSavedReportStatements,
} from '../repositories/saved-report-delete-repository';
import {
  createSavedReportStatements,
  listSavedReports,
} from '../repositories/saved-reports-repository';
import { migrate } from '../schema/migrate';
import { testEntry } from '../testing/entry-fixture';
import { createMemoryClient } from '../testing/memory-client';

let client: DbClient;
afterEach(async () => {
  await client.close();
});

const state: CustomReportState = {
  version: CUSTOM_REPORT_STATE_VERSION,
  filter: { ...EMPTY_REPORT_FILTER, search: 'rent' },
  view: DEFAULT_VIEW_SETTINGS,
};
const report = (id: string, name: string): SavedReport => ({
  id: id as SavedReportId,
  name,
  state,
  sortOrder: 0,
  createdAt: utcMillis(1),
  updatedAt: utcMillis(1),
});
const a = report('a', 'Q4 Clinic');

async function open(...reports: SavedReport[]) {
  client = await createMemoryClient();
  await migrate(client);
  for (const r of reports) await client.transaction(createSavedReportStatements(r, utcMillis(100)));
}
const names = async () =>
  (await listSavedReports(client)).map((r) => `${r.id}:${String(r.sortOrder)}`);
const binIds = async () => (await listAllBinItems(client)).map((item) => item.id);

describe('Saved Report delete', () => {
  it('moves the report to Recently Deleted with a marker; Undo brings it back at its stored place', async () => {
    await open(a);
    await client.transaction(createSavedReportStatements(report('b', 'Other'), utcMillis(200)));
    await client.transaction(createSavedReportStatements(report('c', 'Third'), utcMillis(300)));
    expect(await names()).toEqual(['c:-2', 'b:-1', 'a:0']);

    const live = (await listSavedReports(client)).find((r) => r.id === 'a');
    if (live === undefined) throw new Error('missing report');
    await client.transaction(deleteSavedReportStatements(live, utcMillis(9000), 'g1'));

    expect(await names()).toEqual(['c:-2', 'b:-1']);
    const item = await getBinItem(client, 'g1:a');
    expect(item).toMatchObject({
      itemType: 'saved-report',
      title: 'Q4 Clinic',
      accountIds: [],
      categoryIds: [],
      bookIds: [],
    });
    expect(
      await client.query(
        "SELECT row_id, deleted_at FROM delete_markers WHERE table_name = 'saved_reports'",
      ),
    ).toEqual([{ row_id: 'a', deleted_at: 9000 }]);

    if (item === null) throw new Error('missing bin item');
    await client.transaction(undoDeleteSavedReportStatements(item, utcMillis(9500)));
    expect(await names()).toEqual(['c:-2', 'b:-1', 'a:0']);
    expect((await listSavedReports(client))[2]?.state).toEqual(state);
    expect(await binIds()).toEqual([]);
  });

  it('a restore keeps a gap in the order', async () => {
    await open(a);
    await client.transaction(deleteSavedReportStatements(a, utcMillis(9000), 'g1'));
    await client.transaction(createSavedReportStatements(report('b', 'Other'), utcMillis(9100)));
    const item = await getBinItem(client, 'g1:a');
    if (item === null) throw new Error('missing bin item');
    await client.transaction(restoreStatements(item, utcMillis(9200)));
    expect((await names()).sort()).toEqual(['a:0', 'b:0']);
  });

  it('leaves every Entry untouched', async () => {
    await open(a);
    await client.transaction([createEntryStatement(testEntry({ id: 'e1' as EntryId }))]);
    const before = await getEntry(client, 'e1' as EntryId);
    expect(before).not.toBeNull();
    await client.transaction(deleteSavedReportStatements(a, utcMillis(9000), 'g1'));
    expect(await getEntry(client, 'e1' as EntryId)).toEqual(before);
    expect(await binIds()).toEqual(['g1:a']);
  });

  it('writes nothing when the report is already gone', async () => {
    await open(a);
    await client.transaction(deleteSavedReportStatements(a, utcMillis(9000), 'g1'));
    await client.transaction(deleteSavedReportStatements(a, utcMillis(9500), 'g2'));
    expect(await binIds()).toEqual(['g1:a']);
    expect(await planDeleteSavedReport(client, a.id, utcMillis(9600), 'g3')).toBeNull();
  });

  it('Undo throws and the report stays in Recently Deleted when its name was taken meanwhile (B1)', async () => {
    await open(a);
    await client.transaction(deleteSavedReportStatements(a, utcMillis(9000), 'g1'));
    await client.transaction(
      createSavedReportStatements(report('new', ' q4 clinic '), utcMillis(9100)),
    );

    await expect(getUndoItem(client, 'g1:a')).rejects.toThrow();
    expect(await binIds()).toEqual(['g1:a']);
    expect(await names()).toEqual(['new:0']);
  });

  it('Undo throws when 200 reports exist, and works with room', async () => {
    await open(a);
    await client.transaction(deleteSavedReportStatements(a, utcMillis(9000), 'g1'));
    await client.transaction([
      {
        sql: `WITH RECURSIVE n(i) AS (SELECT 0 UNION ALL SELECT i + 1 FROM n WHERE i + 1 < 200)
          INSERT INTO saved_reports SELECT 'f' || i, 'Filler ' || i, ?, i, 1, 1 FROM n`,
        params: [JSON.stringify(state)],
      },
    ]);
    await expect(getUndoItem(client, 'g1:a')).rejects.toThrow();
    await client.transaction([{ sql: "DELETE FROM saved_reports WHERE id = 'f0'", params: [] }]);
    await expect(getUndoItem(client, 'g1:a')).resolves.toMatchObject({ itemType: 'saved-report' });
  });
});
