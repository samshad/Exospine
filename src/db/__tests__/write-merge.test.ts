// @vitest-environment node
import { type CategoryId, type EntryId, type UtcMillis } from '@/domain';
import { afterEach, describe, expect, it } from 'vitest';

import type { DbClient, Statement } from '../client/db-client';
import { AnswerLostError } from '../client/storage-error';
import { newQueryClient, writeGateOf } from '../hooks/query-client';
import { planRestoreItem } from '../repositories/recently-deleted-restore';
import {
  countWaiting,
  getSyncState,
  isChangedSinceError,
  readMergeBase,
} from '../repositories/sync-state-repository';
import { createSaveTracker } from '../save/save-tracker';
import { buildBackupSnapshot } from '../snapshot/export-snapshot';
import { writeMerge, type MergeWrite } from '../sync/write-merge';
import { categorySeed, entrySeed, testCategory, testEntry } from '../testing';
import { createMemoryStorage } from '../testing/memory-storage';
import { EMPTY_DATA, planOf, sampleEntryRow, setupSyncDb } from './sync-test-helpers';

let clients: DbClient[] = [];

const entryIds = (client: DbClient, id: string) =>
  client.query(`SELECT id FROM entries WHERE id = ?`, [id]);

const mergeOf = (
  base: Awaited<ReturnType<typeof readMergeBase>>,
  entryId: string,
  seen: MergeWrite['seen'] = [],
): MergeWrite => ({
  plan: planOf({ upserts: { ...EMPTY_DATA, entries: [sampleEntryRow(entryId)] } }),
  base,
  incoming: [],
  seen,
});

afterEach(async () => {
  await Promise.all(clients.map((c) => c.close()));
  clients = [];
});

describe('writeMerge and §5 merge table', () => {
  it('writes rows, markers, and seen revisions while pausing triggers so merged rows are not queued', async () => {
    const { client, tracker } = await setupSyncDb(clients);
    const incoming = sampleEntryRow('e-remote');
    const out = await writeMerge(
      { tracker },
      {
        plan: planOf({
          upserts: { ...EMPTY_DATA, entries: [incoming] },
          markers: [
            {
              id: 'm1',
              table_name: 'entries',
              row_id: 'e-old',
              deleted_at: 600,
              created_at: 600,
              updated_at: 600,
            },
          ],
        }),
        base: await readMergeBase(client),
        incoming: [{ ...EMPTY_DATA, entries: [incoming] }],
        seen: [{ id: 'file-1', revision: 'rev-1' }],
      },
    );
    expect(out).toBe('written');
    expect(await countWaiting(client)).toBe(0);
    expect(await getSyncState(client, 'seen:file-1')).toBe('rev-1');
    const snap = await buildBackupSnapshot(client);
    expect(snap.data.entries.some((e) => e.id === 'e-remote')).toBe(true);
    expect(snap.data.delete_markers.some((m) => m.id === 'm1')).toBe(true);
  });

  it('storage refuses -> nothing stored and no save banner (unsavedCount stays 0)', async () => {
    const { client } = await setupSyncDb(clients);
    const failing: DbClient = {
      query: (q, p) => client.query(q, p),
      transaction: () => Promise.reject(new Error('disk full')),
      close: () => client.close(),
    };
    const tracker = createSaveTracker({ client: failing, storage: createMemoryStorage() });
    const out = await writeMerge(
      { tracker },
      mergeOf(await readMergeBase(client), 'e-fail', [{ id: 'file-2', revision: 'rev-2' }]),
    );
    expect(out).toBe('failed');
    expect(tracker.getState().unsavedCount).toBe(0);
    expect(await getSyncState(client, 'seen:file-2')).toBeNull();
    expect(await entryIds(client, 'e-fail')).toEqual([]);
  });

  it('answer lost -> whole merge or nothing, and next check produces the same result', async () => {
    const { client } = await setupSyncDb(clients);
    let dropOnce = true;
    const flaky: DbClient = {
      query: (q, p) => client.query(q, p),
      transaction: async (stmts: readonly Statement[]) => {
        await client.transaction(stmts);
        if (dropOnce) {
          dropOnce = false;
          throw new AnswerLostError('worker lost reply');
        }
      },
      close: () => client.close(),
    };
    const tracker = createSaveTracker({ client: flaky, storage: createMemoryStorage() });
    const merge = mergeOf(await readMergeBase(client), 'e-lost', [
      { id: 'file-3', revision: 'rev-3' },
    ]);
    expect(await writeMerge({ tracker }, merge)).toBe('failed');
    expect(await writeMerge({ tracker }, { ...merge, base: await readMergeBase(client) })).toBe(
      'written',
    );
    expect(await entryIds(client, 'e-lost')).toEqual([{ id: 'e-lost' }]);
  });

  it('local save between read and write -> SQL stale-merge fails whole merge and returns stale', async () => {
    const { client, tracker } = await setupSyncDb(clients);
    const base = await readMergeBase(client);
    await client.transaction(entrySeed([testEntry({ id: 'e-local' as EntryId })]));
    expect(isChangedSinceError(new Error('NOT NULL constraint failed: sync_state.value'))).toBe(
      true,
    );
    expect(isChangedSinceError(new Error('disk full'))).toBe(false);

    const merge = mergeOf(base, 'e-remote', [{ id: 'file-4', revision: 'rev-4' }]);
    expect(await writeMerge({ tracker }, merge)).toBe('stale');
    expect(tracker.getState().unsavedCount).toBe(0);
    expect(await entryIds(client, 'e-remote')).toEqual([]);
    expect(await entryIds(client, 'e-local')).toEqual([{ id: 'e-local' }]);
    expect(await writeMerge({ tracker }, { ...merge, base: await readMergeBase(client) })).toBe(
      'written',
    );
    expect(await entryIds(client, 'e-remote')).toEqual([{ id: 'e-remote' }]);
  });

  it('stores child row even when its parent Account/Category was deleted here', async () => {
    const { client, tracker } = await setupSyncDb(clients);
    const orphan = sampleEntryRow('e-orphan', {
      account_id: 'deleted-acc',
      category_id: 'deleted-cat',
    });
    const out = await writeMerge(
      { tracker },
      {
        plan: planOf({ upserts: { ...EMPTY_DATA, entries: [orphan] } }),
        base: await readMergeBase(client),
        incoming: [],
        seen: [],
      },
    );
    expect(out).toBe('written');
    expect(await client.query(`SELECT id, account_id FROM entries WHERE id = 'e-orphan'`)).toEqual([
      { id: 'e-orphan', account_id: 'deleted-acc' },
    ]);
  });

  it('Use here / stop during merge -> whole or nothing (stopped returns failed)', async () => {
    const { client, tracker } = await setupSyncDb(clients);
    const base = await readMergeBase(client);
    tracker.stop();
    expect(await writeMerge({ tracker }, mergeOf(base, 'e-stopped'))).toBe('failed');
    expect(await entryIds(client, 'e-stopped')).toEqual([]);
  });

  it('Restore pressed after merge removed the bin item -> nothing written and gone outcome', async () => {
    const { client, tracker } = await setupSyncDb(clients);
    await client.transaction([
      {
        sql: `INSERT INTO recently_deleted (id,group_id,item_type,item_id,rows_json,title,amount_minor,currency,entry_date,account_ids,category_ids,book_ids,deleted_at,created_at,updated_at) VALUES ('rd-1','g-1','entry','e-bin','[]','Tea',500,'CAD','2026-01-10','[]','[]','[]',100,100,100)`,
        params: [],
      },
    ]);
    expect(
      await writeMerge(
        { tracker },
        {
          plan: planOf({ deletes: { recently_deleted: ['rd-1'] } }),
          base: await readMergeBase(client),
          incoming: [],
          seen: [],
        },
      ),
    ).toBe('written');
    const planned = await planRestoreItem(client, 'rd-1', 200 as UtcMillis);
    expect(planned.outcome).toEqual({ kind: 'gone' });
    expect(planned.statements).toEqual([]);
  });

  it('serializes Category Merge and writeMerge through writeGate so they never mix', async () => {
    const { client, tracker } = await setupSyncDb(clients);
    await client.transaction(
      categorySeed([
        testCategory({ id: 'c-a' as CategoryId, name: 'A' }),
        testCategory({ id: 'c-b' as CategoryId, name: 'B' }),
      ]),
    );
    const queryClient = newQueryClient();
    const gate = writeGateOf(queryClient);
    if (!gate) throw new Error('expected writeGate');
    const order: string[] = [];
    let signalEntered!: () => void;
    const entered = new Promise<void>((r) => {
      signalEntered = r;
    });

    const mergePromise = gate.whenQuiet(tracker, async () => {
      order.push('sync-merge-start');
      signalEntered();
      const out = await writeMerge(
        { tracker },
        {
          plan: planOf({ upserts: { ...EMPTY_DATA, entries: [sampleEntryRow('e-ser')] } }),
          base: await readMergeBase(client),
          incoming: [],
          seen: [],
        },
      );
      order.push(`sync-merge-${out}`);
      return out;
    });

    await entered;
    const catMerge = queryClient
      .getMutationCache()
      .build(queryClient, {
        mutationFn: () => {
          order.push('category-merge');
          return Promise.resolve('ok');
        },
      })
      .execute(undefined);

    expect(await mergePromise).toEqual({ value: 'written' });
    expect(await catMerge).toBe('ok');
    expect(order).toEqual(['sync-merge-start', 'sync-merge-written', 'category-merge']);
  });
});
