import { seedSaved } from '@/test/seed-saved';
import {
  type AccountId,
  type Entry,
  type ResolutionPlan,
  planResolution,
  RESOLUTION_FIELDS,
  utcMillis,
} from '@/domain';
import { act, renderHook } from '@testing-library/react';
import { describe, expect, it } from 'vitest';

import { wrapperFor } from '@/db/testing';

import { useResolve, useUndoResolution } from '../hooks/use-resolution-writes';
import { createEntryStatement, getEntry } from '../repositories/entries-repository';
import {
  resolutionStatements,
  stampPlan,
  undoResolutionStatements,
} from '../repositories/schedule-statements';
import { markerRows, openBinDatabase } from '../testing/bin-fixture';
import type { Statement } from '../client/db-client';
import type { Database } from '../startup/start-database';
import { amountOf, bill, day, eid, upcoming } from './schedule-fixtures';

const NOW = utcMillis(50_000);

async function seeded(rows: readonly Entry[]): Promise<Database> {
  const database = await openBinDatabase();
  await seedSaved(database.tracker.write('entry:seed-rows', rows.map(createEntryStatement)));
  return database;
}

const pay = (rows: readonly Entry[], nextIds: string[], over: { amount?: number } = {}) =>
  planResolution(rows, {
    action: 'pay',
    paidOn: day('2026-12-06'),
    amount: over.amount === undefined ? null : amountOf(over.amount),
    fromNowOn: false,
    nextIds: nextIds.map(eid),
    nextGroup: null,
    now: NOW,
  });

const ids = async (database: Database) =>
  (await database.client.query<{ id: string }>('SELECT id FROM entries ORDER BY id')).map(
    (row) => row.id,
  );

let writeCount = 0;
const applyStatements = (database: Database, statements: Statement[]) =>
  database.tracker.write(`resolution:test-${String((writeCount += 1))}`, statements);

const run = (database: Database, plan: ResolutionPlan, fields = RESOLUTION_FIELDS) =>
  applyStatements(database, resolutionStatements(stampPlan(plan, NOW), fields));

describe('Undo of a resolution (story 49)', () => {
  it('puts the Entry back as waiting with its dates and amount, and removes the next one', async () => {
    const source = bill('b1', '2026-12-05', { title: 'Rent' });
    const database = await seeded([source]);
    const wrapper = wrapperFor(database);
    const resolve = renderHook(() => useResolve(), { wrapper });
    const undoHook = renderHook(() => useUndoResolution(), { wrapper });
    // Mark paid with the editor's edits (a new title and amount) in the same write.
    const edited = { ...source, title: 'Rent paid', amount: amountOf(1500) };
    const plan = pay([edited], ['b2']);
    const fields = ['title', 'amount', ...RESOLUTION_FIELDS] as const;
    // The plan is made from the edited copy; Undo still restores the row as stored.
    const written = await act(() => resolve.result.current.mutateAsync({ plans: [plan], fields }));
    expect(written.settled).toEqual([]);
    expect(await getEntry(database.client, source.id)).toMatchObject({
      status: 'posted',
      title: 'Rent paid',
      amount: 1500,
      occurredOn: '2026-12-06',
      dueOn: '2026-12-05',
    });
    expect(await getEntry(database.client, eid('b2'))).toMatchObject({
      status: 'scheduled',
      dueOn: '2027-01-05',
    });

    const result = await act(() => undoHook.result.current.mutateAsync(written.undo));
    expect(result).toEqual({ undone: 1, refused: [] });
    expect(await getEntry(database.client, source.id)).toMatchObject({
      status: 'scheduled',
      title: 'Rent',
      amount: 1200,
      occurredOn: '2026-12-05',
      dueOn: '2026-12-05',
      nextOccurrenceCreated: false,
    });
    expect(await getEntry(database.client, eid('b2'))).toBeNull();
    expect((await markerRows(database, 'entries')).map((row) => row.row_id)).toEqual(['b2']);
  });

  it('puts both Transfer halves back and removes both next halves', async () => {
    const shared = { kind: 'transfer', transferGroup: 'tg', seriesId: 's' } as const;
    const out = bill('t-out', '2026-12-05', { ...shared, direction: 'outflow' });
    const into = bill('t-in', '2026-12-05', {
      ...shared,
      direction: 'inflow',
      accountId: 'savings' as AccountId,
    });
    const database = await seeded([out, into]);
    const wrapper = wrapperFor(database);
    const resolve = renderHook(() => useResolve(), { wrapper });
    const undoHook = renderHook(() => useUndoResolution(), { wrapper });
    const plan = planResolution([out, into], {
      action: 'skip',
      paidOn: day('2026-12-06'),
      amount: null,
      fromNowOn: false,
      nextIds: [eid('n-out'), eid('n-in')],
      nextGroup: 'tg2',
      now: NOW,
    });
    const written = await act(() =>
      resolve.result.current.mutateAsync({ plans: [plan], fields: RESOLUTION_FIELDS }),
    );
    expect(await ids(database)).toEqual(['n-in', 'n-out', 't-in', 't-out']);
    await act(() => undoHook.result.current.mutateAsync(written.undo));
    expect(await ids(database)).toEqual(['t-in', 't-out']);
    expect(await getEntry(database.client, eid('t-in'))).toMatchObject({ status: 'scheduled' });
  });
});

describe('Undo after a change (story 50)', () => {
  async function paidWithNext() {
    const database = await seeded([bill('b1', '2026-12-05')]);
    const wrapper = wrapperFor(database);
    const resolve = renderHook(() => useResolve(), { wrapper });
    const plan = pay([bill('b1', '2026-12-05')], ['b2']);
    const written = await act(() =>
      resolve.result.current.mutateAsync({ plans: [plan], fields: RESOLUTION_FIELDS }),
    );
    return { database, wrapper, undo: written.undo };
  }
  const edit = (database: Database, id: string) =>
    database.tracker.write(`entry:edit-${id}`, [
      {
        sql: 'UPDATE entries SET title = ?, updated_at = updated_at + 5 WHERE id = ?',
        params: ['Edited elsewhere', id],
      },
    ]);

  it('refuses when the next occurrence changed since, and changes nothing', async () => {
    const { database, wrapper, undo } = await paidWithNext();
    await edit(database, 'b2');
    const undoHook = renderHook(() => useUndoResolution(), { wrapper });
    const result = await act(() => undoHook.result.current.mutateAsync(undo));
    expect(result).toEqual({ undone: 0, refused: [{ reason: 'changed', count: 1 }] });
    expect(await getEntry(database.client, eid('b1'))).toMatchObject({ status: 'posted' });
    expect(await getEntry(database.client, eid('b2'))).toMatchObject({ title: 'Edited elsewhere' });
  });

  it('refuses when the Entry itself changed since', async () => {
    const { database, wrapper, undo } = await paidWithNext();
    await edit(database, 'b1');
    const undoHook = renderHook(() => useUndoResolution(), { wrapper });
    const result = await act(() => undoHook.result.current.mutateAsync(undo));
    expect(result.refused).toEqual([{ reason: 'changed', count: 1 }]);
    expect(await getEntry(database.client, eid('b1'))).toMatchObject({ status: 'posted' });
  });

  it('writes nothing in SQL when a row changed after the check (all or nothing)', async () => {
    const { database, undo } = await paidWithNext();
    const [first] = undo;
    if (first === undefined) throw new Error('fixture');
    // The next occurrence changed; the Entry itself did not. The Entry's restore must not run.
    await edit(database, 'b2');
    await applyStatements(database, undoResolutionStatements(first, utcMillis(90_000)));
    expect(await getEntry(database.client, eid('b1'))).toMatchObject({ status: 'posted' });
    expect(await getEntry(database.client, eid('b2'))).toMatchObject({ title: 'Edited elsewhere' });
    expect(await markerRows(database, 'entries')).toEqual([]);
  });

  it('writes nothing in SQL when the Entry changed but the next one did not', async () => {
    const { database, undo } = await paidWithNext();
    const [first] = undo;
    if (first === undefined) throw new Error('fixture');
    await edit(database, 'b1');
    await applyStatements(database, undoResolutionStatements(first, utcMillis(90_000)));
    expect(await getEntry(database.client, eid('b2'))).not.toBeNull();
    expect(await getEntry(database.client, eid('b1'))).toMatchObject({ status: 'posted' });
  });
});

describe('Undo of a batch (story 53)', () => {
  it('undoes four and reports one that changed since', async () => {
    const rows = ['u1', 'u2', 'u3', 'u4', 'u5'].map((id) => upcoming(id, '2026-12-05'));
    const database = await seeded(rows);
    const wrapper = wrapperFor(database);
    const resolve = renderHook(() => useResolve(), { wrapper });
    const plans = rows.map((row) => pay([row], []));
    const written = await act(() =>
      resolve.result.current.mutateAsync({ plans, fields: RESOLUTION_FIELDS }),
    );
    expect(written.undo).toHaveLength(5);
    await seedSaved(
      database.tracker.write('entry:edit-u3', [
        {
          sql: "UPDATE entries SET note = 'x', updated_at = updated_at + 5 WHERE id = 'u3'",
          params: [],
        },
      ]),
    );
    const undoHook = renderHook(() => useUndoResolution(), { wrapper });
    const result = await act(() => undoHook.result.current.mutateAsync(written.undo));
    expect(result).toEqual({ undone: 4, refused: [{ reason: 'changed', count: 1 }] });
    const status = async (id: string) => (await getEntry(database.client, eid(id)))?.status;
    expect([
      await status('u1'),
      await status('u2'),
      await status('u3'),
      await status('u4'),
    ]).toEqual(['scheduled', 'scheduled', 'posted', 'scheduled']);
  });
});

describe('a row already settled', () => {
  it('writes nothing, drops the plan and reports its status', async () => {
    const source = bill('b1', '2026-12-05');
    const database = await seeded([{ ...source, status: 'skipped' }]);
    const resolve = renderHook(() => useResolve(), { wrapper: wrapperFor(database) });
    const result = await act(() =>
      resolve.result.current.mutateAsync({
        plans: [pay([source], ['b2'])],
        fields: RESOLUTION_FIELDS,
      }),
    );
    expect(result).toEqual({ undo: [], settled: ['skipped'] });
    expect(await ids(database)).toEqual(['b1']);
    expect(await getEntry(database.client, source.id)).toMatchObject({ status: 'skipped' });
  });

  it('is left alone in SQL when it settled after the read: no update, no next row', async () => {
    const source = bill('b1', '2026-12-05');
    const database = await seeded([source]);
    const plan = pay([source], ['b2']);
    // Another tab paid it between the read and the write.
    await seedSaved(
      database.tracker.write('entry:other-tab', [
        {
          sql: "UPDATE entries SET status = 'posted', title = 'Other tab' WHERE id = 'b1'",
          params: [],
        },
      ]),
    );
    await run(database, plan);
    expect(await ids(database)).toEqual(['b1']);
    expect(await getEntry(database.client, source.id)).toMatchObject({
      status: 'posted',
      title: 'Other tab',
      occurredOn: '2026-12-05',
    });
  });
});

describe('a retried resolution (story 114)', () => {
  it('pays once and makes one next occurrence when the same write runs twice', async () => {
    const source = bill('b1', '2026-12-05');
    const database = await seeded([source]);
    const plan = pay([source], ['b2']);
    await run(database, plan);
    const afterFirst = await getEntry(database.client, source.id);
    await run(database, plan);
    expect(await ids(database)).toEqual(['b1', 'b2']);
    expect(await getEntry(database.client, source.id)).toEqual(afterFirst);
  });
});
