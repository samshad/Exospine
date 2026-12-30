// @vitest-environment node
import {
  CUSTOM_REPORT_STATE_VERSION,
  type CustomReportState,
  DEFAULT_VIEW_SETTINGS,
  EMPTY_REPORT_FILTER,
  type SavedReport,
  type SavedReportId,
  utcMillis,
} from '@/domain';
import { afterEach, describe, expect, it } from 'vitest';

import type { DbClient } from '../client/db-client';
import {
  createSavedReportStatements,
  getSavedReport,
  listSavedReports,
  renameSavedReportStatement,
  reorderSavedReportsStatements,
  updateSavedReportStateStatement,
} from '../repositories/saved-reports-repository';
import { migrate } from '../schema/migrate';
import { createMemoryClient } from '../testing/memory-client';

let client: DbClient;
afterEach(async () => {
  await client.close();
});

const open = async () => {
  client = await createMemoryClient();
  await migrate(client);
};
const now = (n: number) => utcMillis(n);
const state = (over: Partial<CustomReportState['filter']> = {}): CustomReportState => ({
  version: CUSTOM_REPORT_STATE_VERSION,
  filter: { ...EMPTY_REPORT_FILTER, ...over },
  view: DEFAULT_VIEW_SETTINGS,
});
const report = (id: string, over: Partial<SavedReport> = {}): SavedReport => ({
  id: id as SavedReportId,
  name: id,
  state: state(),
  sortOrder: 0,
  createdAt: now(1),
  updatedAt: now(1),
  ...over,
});
const add = (r: SavedReport, at = 10) =>
  client.transaction(createSavedReportStatements(r, now(at)));
const order = async () =>
  (await listSavedReports(client)).map((r) => `${r.id}:${String(r.sortOrder)}`);

describe('Saved Report repository', () => {
  it('migration 0430 makes the table with its columns and no foreign keys', async () => {
    await open();
    const columns = await client.query<{ name: string }>(
      "SELECT name FROM pragma_table_info('saved_reports')",
    );
    expect(columns.map((c) => c.name)).toEqual([
      'id',
      'name',
      'filter',
      'sort_order',
      'created_at',
      'updated_at',
    ]);
    expect(await client.query("SELECT * FROM pragma_foreign_key_list('saved_reports')")).toEqual(
      [],
    );
  });

  it('puts a new report first without restamping the rest', async () => {
    await open();
    await add(report('a'));
    await add(report('b'), 20);
    await add(report('c'), 30);
    expect(await order()).toEqual(['c:-2', 'b:-1', 'a:0']);
  });

  it('reads the stored state and stamps back', async () => {
    await open();
    const saved = report('a', { state: state({ search: 'milk' }) });
    await add(saved, 10);
    expect(await getSavedReport(client, saved.id)).toEqual({
      ...saved,
      createdAt: now(10),
      updatedAt: now(10),
    });
    expect(await getSavedReport(client, 'nope' as SavedReportId)).toBeNull();
  });

  it('reads in sort_order then name', async () => {
    await open();
    await client.transaction([
      {
        sql: `INSERT INTO saved_reports VALUES ('x', 'Zed', ?, 1, 1, 1), ('y', 'Alpha', ?, 1, 1, 1), ('z', 'Mid', ?, 0, 1, 1)`,
        params: [JSON.stringify(state()), JSON.stringify(state()), JSON.stringify(state())],
      },
    ]);
    expect((await listSavedReports(client)).map((r) => r.name)).toEqual(['Mid', 'Alpha', 'Zed']);
  });

  it('writes nothing once 200 reports exist', async () => {
    await open();
    for (let i = 0; i < 200; i += 1) await add(report(`r${String(i)}`), 10 + i);
    expect(await listSavedReports(client)).toHaveLength(200);
    const before = await order();
    await add(report('extra'), 5000);
    expect(await listSavedReports(client)).toHaveLength(200);
    expect(await order()).toEqual(before);
    expect(await getSavedReport(client, 'extra' as SavedReportId)).toBeNull();
  });

  it('Save Changes keeps a stored with-tax choice, the name and the place', async () => {
    await open();
    await add(report('a'));
    const withTax = state({ tax: { kind: 'with' } });
    await client.transaction([
      updateSavedReportStateStatement('a' as SavedReportId, withTax, now(50)),
    ]);
    const read = await getSavedReport(client, 'a' as SavedReportId);
    expect(read?.state.filter.tax).toEqual({ kind: 'with' });
    expect(read?.name).toBe('a');
    expect(read?.sortOrder).toBe(0);
    expect(read?.updatedAt).toBe(50);
  });

  it('renames one report', async () => {
    await open();
    await add(report('a'));
    await client.transaction([renameSavedReportStatement('a' as SavedReportId, 'Q4', now(50))]);
    expect((await getSavedReport(client, 'a' as SavedReportId))?.name).toBe('Q4');
  });

  it('reorders to places 0 to n-1', async () => {
    await open();
    for (const id of ['a', 'b', 'c']) await add(report(id), 10);
    const current = await listSavedReports(client);
    expect(current.map((r) => r.id)).toEqual(['c', 'b', 'a']);
    const next = ['a', 'c', 'b'] as SavedReportId[];
    await client.transaction(reorderSavedReportsStatements(current, next, now(60)));
    expect(await order()).toEqual(['a:0', 'c:1', 'b:2']);
  });
});
