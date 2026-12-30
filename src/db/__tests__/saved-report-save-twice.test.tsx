import { type SavedReportId, utcMillis } from '@/domain';
import { act, renderHook } from '@testing-library/react';
import { afterEach, describe, expect, it } from 'vitest';

import type { DbClient, Statement } from '../client/db-client';
import { useRestoreItem } from '../hooks/use-restore-writes';
import { useDeleteSavedReport, useUndoDeleteSavedReport } from '../hooks/use-saved-report-delete';
import {
  type CreateSavedReportResult,
  useCreateSavedReport,
  useRenameSavedReport,
  useUpdateSavedReport,
} from '../hooks/use-saved-report-writes';
import {
  createSavedReportStatements,
  listSavedReports,
} from '../repositories/saved-reports-repository';
import { startDatabase } from '../startup/start-database';
import { fixedOwnership } from '../testing/fake-tabs';
import { createMemoryClient } from '../testing/memory-client';
import { createMemoryStorage } from '../testing/memory-storage';
import { wrapperFor } from '../testing/query-wrapper';
import { reportStateOf } from '../testing/saved-report-fixture';
import { openFakeDrive } from '../testing/fake-drive';
import { createFakeLoginPort } from '../testing/fake-login-port';

const A = 'a' as SavedReportId;
const B = 'b' as SavedReportId;
let stop = (): void => undefined;
afterEach(() => {
  stop();
});

/** The disk refuses a write (`fails`), or stores it and loses the answer (`loses`; only of a create: `loses-create`). */
type Disk = 'works' | 'fails' | 'loses' | 'loses-create';

/** `others` are stored before the first press, each one above the last. */
async function setUp(others: readonly string[] = []) {
  const db: DbClient = await createMemoryClient();
  const disk: { mode: Disk; hold: Promise<void> } = { mode: 'works', hold: Promise.resolve() };
  const started = await startDatabase({
    checkSupport: () => Promise.resolve({ ok: true, value: true }),
    ownership: fixedOwnership(),
    openClient: () =>
      Promise.resolve({
        ...db,
        transaction: async (statements: readonly Statement[]) => {
          await disk.hold;
          if (disk.mode === 'fails') throw new Error('disk busy');
          await db.transaction(statements);
          const creates = statements.some(({ sql }) => sql.includes('SELECT ?, ?, ?, 0, ?, ?'));
          if (disk.mode === 'loses' || (disk.mode === 'loses-create' && creates))
            throw new Error('no answer');
        },
      }),
    requestPersistence: () => Promise.resolve(),
    storage: createMemoryStorage(),
    login: createFakeLoginPort(),
    drive: openFakeDrive,
  });
  if (started.kind !== 'ready') throw new Error('database did not start');
  const { client, tracker } = started.database;
  stop = () => {
    tracker.stop();
  };
  const at = utcMillis(1);
  for (const name of others) {
    const id = name as SavedReportId;
    const state = reportStateOf({});
    await db.transaction(
      createSavedReportStatements(
        { id, name, state, sortOrder: 0, createdAt: at, updatedAt: at },
        at,
      ),
    );
  }
  const { result } = renderHook(
    () => ({
      create: useCreateSavedReport(),
      rename: useRenameSavedReport(),
      update: useUpdateSavedReport(),
      remove: useDeleteSavedReport(),
      undo: useUndoDeleteSavedReport(),
      'put back': useRestoreItem(),
    }),
    { wrapper: wrapperFor(started.database) },
  );
  /** One press of Save: its result, or `kept` while the Save Tracker holds it. */
  const press = async (id: SavedReportId, name: string, search = '') => {
    let outcome: CreateSavedReportResult | 'kept' = 'kept';
    await act(async () => {
      try {
        outcome = await result.current.create.mutateAsync({
          id,
          name,
          state: reportStateOf({ search }),
        });
      } catch (error) {
        expect(error).toHaveProperty('message', 'Not saved yet; retrying.');
      }
    });
    return outcome;
  };
  const list = async () =>
    (await listSavedReports(client)).map((row) => `${row.name}:${String(row.sortOrder)}`);
  return { client, disk, tracker, result, press, list };
}

describe('Save Report pressed more than once in one dialog', () => {
  it('makes one report, with the second name, when storage failed both times', async () => {
    const { client, disk, tracker, press, list } = await setUp();
    disk.mode = 'fails';
    expect(await press(A, 'Tax')).toBe('kept');
    expect(await press(A, 'Tax 2026', 'milk')).toBe('kept');
    disk.mode = 'works';
    await act(() => tracker.flush());
    expect(await list()).toEqual(['Tax 2026:0']);
    expect((await listSavedReports(client))[0]?.state.filter.search).toBe('milk');
  });

  it('makes one report when the first try was stored and its answer lost', async () => {
    const { disk, tracker, press, list } = await setUp(['Old', 'New']);
    disk.mode = 'loses';
    expect(await press(A, 'Tax')).toBe('kept');
    expect(await list()).toEqual(['Tax:-2', 'New:-1', 'Old:0']);
    disk.mode = 'works';
    expect(await press(A, 'Tax')).toEqual({ kind: 'created', id: A });
    await act(() => tracker.flush());
    expect(await list()).toEqual(['Tax:-2', 'New:-1', 'Old:0']);
  });

  it('lets a late repeat of a stored first try pass without a change', async () => {
    const { disk, tracker, press, list } = await setUp(['Old']);
    disk.mode = 'loses';
    await press(A, 'Tax');
    disk.mode = 'works';
    expect(await act(() => tracker.flush())).toBe(true);
    expect(await list()).toEqual(['Tax:-1', 'Old:0']);
  });

  it('gives the stored first try the second name', async () => {
    const { disk, press, list } = await setUp(['Old']);
    disk.mode = 'loses';
    await press(A, 'Tax');
    disk.mode = 'works';
    expect(await press(A, 'Tax 2026')).toEqual({ kind: 'created', id: A });
    expect(await list()).toEqual(['Tax 2026:-1', 'Old:0']);
  });

  it('gives it the second name and state too when the first try lands during the second press', async () => {
    const { client, disk, tracker, press, list } = await setUp(['Old']);
    disk.mode = 'fails';
    await press(A, 'Tax');
    disk.mode = 'works';
    let release = (): void => undefined;
    disk.hold = new Promise((resolve) => {
      release = resolve;
    });
    const retry = tracker.flush();
    const second = press(A, 'Tax 2026', 'milk');
    // By now the second press has read the list, and waits behind the retry.
    await new Promise((resolve) => setTimeout(resolve, 20));
    release();
    await retry;
    expect(await second).toEqual({ kind: 'created', id: A });
    expect(await list()).toEqual(['Tax 2026:-1', 'Old:0']);
    expect((await listSavedReports(client))[0]?.state.filter.search).toBe('milk');
  });

  it('does not refuse the second press when the first try took the last place', async () => {
    const { disk, press, list } = await setUp(
      Array.from({ length: 199 }, (_, index) => `r${String(index)}`),
    );
    disk.mode = 'loses';
    await press(A, 'Tax');
    disk.mode = 'works';
    expect(await press(A, 'Tax 2026')).toEqual({ kind: 'created', id: A });
    const names = await list();
    expect(names).toHaveLength(200);
    expect(names[0]).toBe('Tax 2026:-199');
  });

  it('refuses the name of another report on the first and on the second press', async () => {
    const { disk, press, list } = await setUp(['Other']);
    expect(await press(A, ' other ')).toEqual({ kind: 'name-taken' });
    disk.mode = 'loses';
    await press(A, 'Tax');
    disk.mode = 'works';
    expect(await press(A, 'OTHER')).toEqual({ kind: 'name-taken' });
    expect(await list()).toEqual(['Tax:-1', 'Other:0']);
  });

  it('makes two reports for two dialogs', async () => {
    const { disk, press, list } = await setUp();
    disk.mode = 'fails';
    await press(A, 'Tax');
    disk.mode = 'works';
    expect(await press(B, 'Rent')).toEqual({ kind: 'created', id: B });
    expect(await list()).toEqual(['Rent:-1', 'Tax:0']);
  });
});

describe('a first try that was stored, its answer lost', () => {
  /** The report is in the list, and the Save Tracker still holds its create. */
  async function storedAndKept() {
    const app = await setUp();
    app.disk.mode = 'loses';
    await app.press(A, 'Tax');
    const [report] = await listSavedReports(app.client);
    if (report === undefined) throw new Error('the first try was not stored');
    return { ...app, id: report.id };
  }

  it('leaves a later Rename and Save Changes as they are', async () => {
    const { client, disk, tracker, result, id } = await storedAndKept();
    disk.mode = 'works';
    await act(() => result.current.rename.mutateAsync({ id, name: 'Clinic' }));
    await act(() =>
      result.current.update.mutateAsync({ id, state: reportStateOf({ search: 'milk' }) }),
    );
    expect(await act(() => tracker.flush())).toBe(true);
    const reports = await listSavedReports(client);
    expect(reports.map((row) => [row.name, row.state.filter.search])).toEqual([['Clinic', 'milk']]);
  });

  it('stays deleted when the repeat works at the delete', async () => {
    const { disk, tracker, result, id, list } = await storedAndKept();
    disk.mode = 'works';
    await act(() => result.current.remove.mutateAsync({ savedReportId: id }));
    await act(() => tracker.flush());
    expect(await list()).toEqual([]);
  });

  it.each(['undo', 'put back'] as const)(
    'comes back with %s, and a repeat after that changes nothing',
    async (way) => {
      const { disk, tracker, result, id, list } = await storedAndKept();
      disk.mode = 'loses-create';
      const done = await act(() => result.current.remove.mutateAsync({ savedReportId: id }));
      if (done.kind !== 'deleted') throw new Error('not deleted');
      await act(async () => {
        await result.current[way].mutateAsync({ itemId: done.itemId });
      });
      expect(await list()).toEqual(['Tax:0']);
      disk.mode = 'works';
      expect(await act(() => tracker.flush())).toBe(true);
      expect(await list()).toEqual(['Tax:0']);
    },
  );

  it('stays deleted when the answer of the repeat is lost too', async () => {
    const { disk, tracker, result, id, list } = await storedAndKept();
    disk.mode = 'loses-create';
    await act(() => result.current.remove.mutateAsync({ savedReportId: id }));
    expect(await list()).toEqual([]);
    disk.mode = 'works';
    await act(() => tracker.flush());
    expect(await list()).toEqual([]);
  });
});
