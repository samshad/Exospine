import {
  CUSTOM_REPORT_STATE_VERSION,
  type CustomReportState,
  customReportStateJson,
  DEFAULT_VIEW_SETTINGS,
  EMPTY_REPORT_FILTER,
  type SavedReportId,
} from '@/domain';
import { QueryClient } from '@tanstack/react-query';
import { act, renderHook, waitFor } from '@testing-library/react';
import { describe, expect, it } from 'vitest';

import { listSavedReports } from '../repositories/saved-reports-repository';
import {
  useCreateSavedReport,
  useRenameSavedReport,
  useReorderSavedReports,
  useUpdateSavedReport,
} from '../hooks/use-saved-report-writes';
import { queryKeys } from '../hooks/query-keys';
import { useSavedReport, useSavedReports } from '../hooks/use-saved-reports';
import { startDatabase } from '../startup/start-database';
import { fixedOwnership } from '../testing/fake-tabs';
import { createMemoryClient } from '../testing/memory-client';
import { createMemoryStorage } from '../testing/memory-storage';
import { wrapperFor } from '../testing/query-wrapper';
import { openFakeDrive } from '../testing/fake-drive';
import { createFakeLoginPort } from '../testing/fake-login-port';

const state = (over: Partial<CustomReportState['filter']> = {}): CustomReportState => ({
  version: CUSTOM_REPORT_STATE_VERSION,
  filter: { ...EMPTY_REPORT_FILTER, ...over },
  view: DEFAULT_VIEW_SETTINGS,
});

async function start() {
  const started = await startDatabase({
    checkSupport: () => Promise.resolve({ ok: true, value: true }),
    ownership: fixedOwnership(),
    openClient: createMemoryClient,
    requestPersistence: () => Promise.resolve(),
    storage: createMemoryStorage(),
    login: createFakeLoginPort(),
    drive: openFakeDrive,
  });
  if (started.kind !== 'ready') throw new Error('database did not start');
  return started.database;
}

const fillTo = (count: number) => ({
  sql: `WITH RECURSIVE n(i) AS (SELECT 0 UNION ALL SELECT i + 1 FROM n WHERE i + 1 < ?)
    INSERT INTO saved_reports SELECT 'f' || i, 'Filler ' || i, ?, i, 1, 1 FROM n`,
  params: [count, customReportStateJson(state())],
});

let made = 0;
/** The input of one more create, with an id of its own. */
const newReport = (name: string) => {
  made += 1;
  return { id: `new-${String(made)}` as SavedReportId, name, state: state() };
};

describe('Saved Report hooks', () => {
  it('creates new first, refreshes the list, and reads one report back', async () => {
    const database = await start();
    const { result } = renderHook(
      () => ({ list: useSavedReports(), create: useCreateSavedReport() }),
      { wrapper: wrapperFor(database) },
    );
    await waitFor(() => {
      expect(result.current.list.data).toEqual([]);
    });
    await act(() => result.current.create.mutateAsync(newReport('A')));
    let second = 'unset' as SavedReportId;
    await act(async () => {
      const made = await result.current.create.mutateAsync(newReport('B'));
      if (made.kind === 'created') second = made.id;
    });
    await waitFor(() => {
      expect(result.current.list.data?.map((r) => `${r.name}:${String(r.sortOrder)}`)).toEqual([
        'B:-1',
        'A:0',
      ]);
    });
    const one = renderHook(() => useSavedReport(second), {
      wrapper: wrapperFor(database),
    });
    await waitFor(() => {
      expect(one.result.current.data?.name).toBe('B');
    });
  });

  it('reports invalidated only from an invalidation until the row is read again', async () => {
    const database = await start();
    const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    const wrapper = wrapperFor(database, queryClient);
    const made = renderHook(() => useCreateSavedReport(), { wrapper });
    let id = 'unset' as SavedReportId;
    await act(async () => {
      const result = await made.result.current.mutateAsync(newReport('A'));
      if (result.kind === 'created') id = result.id;
    });
    const first = renderHook(() => useSavedReport(id), { wrapper });
    await waitFor(() => {
      expect(first.result.current.data?.name).toBe('A');
    });
    expect(first.result.current.invalidated).toBe(false);
    first.unmount();

    await act(() => queryClient.invalidateQueries({ queryKey: queryKeys.savedReport(id) }));
    // Inactive: marked, not refetched.
    const again = renderHook(() => useSavedReport(id), { wrapper });
    expect(again.result.current.invalidated).toBe(true);
    await waitFor(() => {
      expect(again.result.current.invalidated).toBe(false);
    });
    again.unmount();

    const plain = renderHook(() => useSavedReport(id), { wrapper });
    expect(plain.result.current.invalidated).toBe(false);
  });

  it('refuses a taken name before writing, ignoring case and outer spaces', async () => {
    const database = await start();
    const { result } = renderHook(() => useCreateSavedReport(), { wrapper: wrapperFor(database) });
    await act(() => result.current.mutateAsync(newReport('Q4')));
    let outcome: unknown;
    await act(async () => {
      outcome = await result.current.mutateAsync(newReport(' q4 '));
    });
    expect(outcome).toEqual({ kind: 'name-taken' });
    expect(await listSavedReports(database.client)).toHaveLength(1);
  });

  it('refuses at 200 before writing', async () => {
    const database = await start();
    await database.tracker.write('saved-report-action:fill', [fillTo(200)]);
    const { result } = renderHook(() => useCreateSavedReport(), { wrapper: wrapperFor(database) });
    let outcome: unknown;
    await act(async () => {
      outcome = await result.current.mutateAsync(newReport('New'));
    });
    expect(outcome).toEqual({ kind: 'full' });
    expect(await listSavedReports(database.client)).toHaveLength(200);
  });

  it('returns full, never a false success, when the SQL guard holds the create back (B7)', async () => {
    const database = await start();
    await database.tracker.write('saved-report-action:fill', [fillTo(200)]);
    // The hook reads a stale, empty list (another tab filled it after the read).
    let stale = true;
    const client = new Proxy(database.client, {
      get(target, prop, receiver) {
        if (prop !== 'query') return Reflect.get(target, prop, receiver) as unknown;
        return (sql: string, params?: readonly never[]) => {
          if (stale && sql.includes('FROM saved_reports ORDER BY')) {
            stale = false;
            return Promise.resolve([]);
          }
          return target.query(sql, params);
        };
      },
    });
    const { result } = renderHook(() => useCreateSavedReport(), {
      wrapper: wrapperFor({ ...database, client }),
    });
    let outcome: unknown;
    await act(async () => {
      outcome = await result.current.mutateAsync(newReport('New'));
    });
    expect(outcome).toEqual({ kind: 'full' });
    expect(await listSavedReports(database.client)).toHaveLength(200);
  });

  it('Save Changes keeps a with-tax choice while Tax is off, and Rename checks other names', async () => {
    const database = await start();
    const { result } = renderHook(
      () => ({
        create: useCreateSavedReport(),
        update: useUpdateSavedReport(),
        rename: useRenameSavedReport(),
        list: useSavedReports(),
      }),
      { wrapper: wrapperFor(database) },
    );
    let id = 'unset' as SavedReportId;
    await act(async () => {
      const made = await result.current.create.mutateAsync(newReport('A'));
      if (made.kind === 'created') id = made.id;
      await result.current.create.mutateAsync(newReport('B'));
    });
    await act(() =>
      result.current.update.mutateAsync({
        id: id,
        state: state({ tax: { kind: 'with' } }),
      }),
    );
    let outcomes: unknown[] = [];
    await act(async () => {
      outcomes = [
        await result.current.rename.mutateAsync({ id: id, name: 'b' }),
        await result.current.rename.mutateAsync({ id: id, name: ' a ' }),
        await result.current.rename.mutateAsync({ id: id, name: 'C' }),
      ];
    });
    expect(outcomes).toEqual([{ kind: 'name-taken' }, { kind: 'renamed' }, { kind: 'renamed' }]);
    const read = (await listSavedReports(database.client)).find((r) => r.id === id);
    expect(read?.name).toBe('C');
    expect(read?.state.filter.tax).toEqual({ kind: 'with' });
    await waitFor(() => {
      expect(result.current.list.data?.find((r) => r.id === id)?.name).toBe('C');
    });
  });

  it('a Rename never shares a save key with Save Changes, so it cannot replace a waiting one', async () => {
    const database = await start();
    const keys: string[] = [];
    const tracker = new Proxy(database.tracker, {
      get(target, prop, receiver) {
        if (prop !== 'write') return Reflect.get(target, prop, receiver) as unknown;
        return (key: Parameters<typeof target.write>[0], statements: readonly never[]) => {
          keys.push(key);
          return target.write(key, statements);
        };
      },
    });
    const { result } = renderHook(
      () => ({
        create: useCreateSavedReport(),
        update: useUpdateSavedReport(),
        rename: useRenameSavedReport(),
      }),
      { wrapper: wrapperFor({ ...database, tracker }) },
    );
    let id = 'unset' as SavedReportId;
    await act(async () => {
      const made = await result.current.create.mutateAsync(newReport('A'));
      if (made.kind === 'created') id = made.id;
    });
    await act(() => result.current.update.mutateAsync({ id, state: state({ search: 'x' }) }));
    await act(() => result.current.rename.mutateAsync({ id, name: 'B' }));
    const [, updateKey, renameKey] = keys;
    expect(updateKey).toBe(`saved-report:${id}`);
    expect(renameKey).not.toBe(updateKey);
  });

  it('reorders to 0 to n-1', async () => {
    const database = await start();
    const { result } = renderHook(
      () => ({ create: useCreateSavedReport(), reorder: useReorderSavedReports() }),
      { wrapper: wrapperFor(database) },
    );
    for (const name of ['A', 'B', 'C']) {
      await act(() => result.current.create.mutateAsync(newReport(name)));
    }
    const current = await listSavedReports(database.client);
    const ids = current.map((r) => r.id);
    await act(() =>
      result.current.reorder.mutateAsync({ current, orderedIds: [...ids].reverse() }),
    );
    const after = await listSavedReports(database.client);
    expect(after.map((r) => `${r.name}:${String(r.sortOrder)}`)).toEqual(['A:0', 'B:1', 'C:2']);
  });
});
