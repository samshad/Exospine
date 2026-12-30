import { act, renderHook, waitFor } from '@testing-library/react';
import { describe, expect, expectTypeOf, it } from 'vitest';

import {
  type PlannedWrite,
  type UnaskedWrite,
  type usePlannedWrite,
  voidWrite,
} from '../hooks/planned-write';
import type { useGuardedDelete, useReadThenWrite } from '../hooks/read-then-write';
import { useAutoAddTitles, useSetAutoAddTitles } from '../hooks/use-auto-add-titles';
import { saveKeys } from '../save/save-keys';
import { type Database, startDatabase } from '../startup/start-database';
import { createMemoryClient } from '../testing/memory-client';
import { createMemoryStorage } from '../testing/memory-storage';
import { fixedOwnership } from '../testing/fake-tabs';
import { wrapperFor } from '../testing/query-wrapper';
import { openFakeDrive } from '../testing/fake-drive';
import { createFakeLoginPort } from '../testing/fake-login-port';

async function openDatabase(): Promise<Database> {
  const result = await startDatabase({
    checkSupport: () => Promise.resolve({ ok: true, value: true }),
    ownership: fixedOwnership(),
    openClient: createMemoryClient,
    requestPersistence: () => Promise.resolve(),
    storage: createMemoryStorage(),
    login: createFakeLoginPort(),
    drive: openFakeDrive,
  });
  if (result.kind !== 'ready') throw new Error('database did not start');
  return result.database;
}

describe('usePlannedWrite', () => {
  it('saves through the Save Tracker, then refreshes the listed queries', async () => {
    const database = await openDatabase();
    const wrapper = wrapperFor(database);
    const { result } = renderHook(
      () => ({ setting: useAutoAddTitles(), write: useSetAutoAddTitles() }),
      { wrapper },
    );
    await waitFor(() => {
      expect(result.current.setting.data).toBe(true);
    });

    await act(() => result.current.write.mutateAsync(false));

    await waitFor(() => {
      expect(result.current.setting.data).toBe(false);
    });
  });

  it('voidWrite hands back the key and statements with no result', () => {
    expect(voidWrite(saveKeys.categoryOrder, [{ sql: 'SELECT 1' }])).toEqual({
      key: saveKeys.categoryOrder,
      statements: [{ sql: 'SELECT 1' }],
      result: undefined,
    });
  });
});

/** A write that has to ask about a filed return. */
type AskingWrite = Required<PlannedWrite<number>>;
type PlannedPlan = Parameters<typeof usePlannedWrite<null, number>>[0];
type GuardedPlan = Parameters<typeof useGuardedDelete<null, number>>[0];
type ReadThenPlan = Parameters<typeof useReadThenWrite<null, number>>[0];

describe('a filed part where nothing asks', () => {
  it('does not fit the plan of usePlannedWrite or useGuardedDelete', () => {
    expectTypeOf<AskingWrite>().not.toExtend<ReturnType<PlannedPlan>>();
    expectTypeOf<AskingWrite>().not.toExtend<Awaited<ReturnType<GuardedPlan>>>();
  });

  it('leaves an unasked write fit for useReadThenWrite', () => {
    expectTypeOf<UnaskedWrite<number>>().toExtend<Awaited<ReturnType<ReadThenPlan>>>();
  });
});
