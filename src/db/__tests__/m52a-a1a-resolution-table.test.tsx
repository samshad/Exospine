import { seedSaved } from '@/test/seed-saved';
import { type Entry, planResolution, RESOLUTION_FIELDS, utcMillis } from '@/domain';
import { act, renderHook } from '@testing-library/react';
import { describe, expect, it } from 'vitest';

import type { Statement } from '../client/db-client';
import { useAutoPayRun } from '../hooks/use-auto-pay-run';
import { useResolve, useUndoResolution } from '../hooks/use-resolution-writes';
import { createEntryStatement, getEntry } from '../repositories/entries-repository';
import { insertMarkerStatement } from '../repositories/marker-statements';
import { readNextStates } from '../repositories/schedule-queries';
import { resolutionStatements, stampPlan } from '../repositories/schedule-statements';
import { setAutoPaySettingStatement } from '../repositories/settings-repository';
import type { Database } from '../startup/start-database';
import { openBinDatabase } from '../testing/bin-fixture';
import { wrapperFor } from '../testing/query-wrapper';
import { bill, day, eid, upcoming } from './schedule-fixtures';

const TODAY = day('2026-12-10');
const NOW = utcMillis(50_000);

async function seeded(rows: readonly Entry[], autoPay = false): Promise<Database> {
  const database = await openBinDatabase();
  const stmts: Statement[] = rows.map(createEntryStatement);
  if (autoPay) stmts.push(setAutoPaySettingStatement('repeating', true, NOW));
  await seedSaved(database.tracker.write('entry:seed', stmts));
  return database;
}

const insertMarker = (database: Database, id: string, deletedAt: number) =>
  seedSaved(
    database.tracker.write(`entry:marker-${id}-${String(deletedAt)}`, [
      insertMarkerStatement({
        id: `m-${id}-${String(deletedAt)}`,
        tableName: 'entries',
        rowId: id,
        deletedAt: utcMillis(deletedAt),
      }),
    ]),
  );

const pressPlan = (row: Entry, action: 'pay' | 'skip' = 'pay') =>
  planResolution([row], {
    action,
    paidOn: TODAY,
    amount: null,
    fromNowOn: false,
    fallbackId: () => 'fb',
    stamp: 'now',
    now: NOW,
  });

describe('readNextStates', () => {
  it('reads stored rows and newest Delete Marker for <base>_n<number> stripping _n suffix', async () => {
    const database = await seeded([
      bill('rent', '2026-12-05'),
      bill('rent_n1', '2027-01-05', { seriesId: 'rent' }),
    ]);
    await insertMarker(database, 'rent_n2', 1_000);
    await insertMarker(database, 'rent_n2', 4_500);
    const states = await readNextStates(database.client, ['rent_n1']);
    expect(states.get('rent_n1')).toEqual({ stored: true, markerAt: null });
    expect(states.get('rent_n2')).toEqual({ stored: false, markerAt: 4_500 });
    expect(states.has('rent')).toBe(false);
  });
});

describe('Found for the next id — Auto-pay (real DB)', () => {
  it('row 1 (Nothing): pays and creates <id>_n1 with after-source stamp', async () => {
    const source = bill('b1', '2026-12-05', { updatedAt: utcMillis(2_000) });
    const database = await seeded([source], true);
    const { result } = renderHook(() => useAutoPayRun(), { wrapper: wrapperFor(database) });
    const res = await act(() => result.current.mutateAsync({ today: TODAY }));
    expect(res.paid).toBe(1);
    expect(await getEntry(database.client, eid('b1'))).toMatchObject({
      status: 'posted',
      updatedAt: 2_001,
      nextOccurrenceCreated: true,
    });
    expect(await getEntry(database.client, eid('b1_n1'))).toMatchObject({
      status: 'scheduled',
      dueOn: '2027-01-05',
      createdAt: 2_001,
      updatedAt: 2_001,
    });
  });

  it('row 2 (Row exists): pays b1, leaves existing b1_n1 untouched', async () => {
    const source = bill('b1', '2026-12-05', { updatedAt: utcMillis(2_000) });
    const existing = bill('b1_n1', '2027-01-15', { title: 'Edited next', seriesId: 'b1' });
    const database = await seeded([source, existing], true);
    const { result } = renderHook(() => useAutoPayRun(), { wrapper: wrapperFor(database) });
    const res = await act(() => result.current.mutateAsync({ today: TODAY }));
    expect(res.paid).toBe(1);
    expect(await getEntry(database.client, eid('b1'))).toMatchObject({
      status: 'posted',
      nextOccurrenceCreated: true,
    });
    expect(await getEntry(database.client, eid('b1_n1'))).toMatchObject({
      title: 'Edited next',
      dueOn: '2027-01-15',
    });
  });

  it('row 3 (Marker older than stamp): pays and recreates b1_n1', async () => {
    const source = bill('b1', '2026-12-05', { updatedAt: utcMillis(2_000) });
    const database = await seeded([source], true);
    await insertMarker(database, 'b1_n1', 2_000); // older than 2001
    const { result } = renderHook(() => useAutoPayRun(), { wrapper: wrapperFor(database) });
    await act(() => result.current.mutateAsync({ today: TODAY }));
    expect(await getEntry(database.client, eid('b1_n1'))).toMatchObject({
      status: 'scheduled',
      updatedAt: 2_001,
    });
  });

  it('row 4 (Marker >= stamp): pays b1 and makes NO b1_n1', async () => {
    const source = bill('b1', '2026-12-05', { updatedAt: utcMillis(2_000) });
    const database = await seeded([source], true);
    await insertMarker(database, 'b1_n1', 2_001);
    const { result } = renderHook(() => useAutoPayRun(), { wrapper: wrapperFor(database) });
    await act(() => result.current.mutateAsync({ today: TODAY }));
    expect(await getEntry(database.client, eid('b1'))).toMatchObject({
      status: 'posted',
      nextOccurrenceCreated: true,
    });
    expect(await getEntry(database.client, eid('b1_n1'))).toBeNull();
  });
});

describe('Found for the next id — Press (real DB)', () => {
  it('row 2 (Row exists): pays and leaves stored b1_n1 untouched', async () => {
    const source = bill('b1', '2026-12-05');
    const existing = bill('b1_n1', '2027-01-20', { title: 'Custom next', seriesId: 'b1' });
    const database = await seeded([source, existing]);
    const { result } = renderHook(() => useResolve(), { wrapper: wrapperFor(database) });
    await act(() =>
      result.current.mutateAsync({ plans: [pressPlan(source)], fields: RESOLUTION_FIELDS }),
    );
    expect(await getEntry(database.client, eid('b1'))).toMatchObject({
      status: 'posted',
      nextOccurrenceCreated: true,
    });
    expect(await getEntry(database.client, eid('b1_n1'))).toMatchObject({
      title: 'Custom next',
      dueOn: '2027-01-20',
    });
  });

  it('row 4 (Marker >= now): stamps paid and next above marker and creates b1_n1', async () => {
    const source = bill('b1', '2026-12-05');
    const database = await seeded([source]);
    const futureMarker = Date.now() + 60_000;
    await insertMarker(database, 'b1_n1', futureMarker);
    const { result } = renderHook(() => useResolve(), { wrapper: wrapperFor(database) });
    await act(() =>
      result.current.mutateAsync({ plans: [pressPlan(source)], fields: RESOLUTION_FIELDS }),
    );
    const paid = await getEntry(database.client, eid('b1'));
    const next = await getEntry(database.client, eid('b1_n1'));
    expect(paid?.status).toBe('posted');
    expect(paid?.updatedAt).toBe(futureMarker + 1);
    expect(next?.status).toBe('scheduled');
    expect(next?.updatedAt).toBe(futureMarker + 1);
  });
});

describe('Boss-Man refinement #2 — Undo guard without a next row', () => {
  it('re-sending a resolution after Undo does nothing even when the plan has no next row', async () => {
    const oneOff = upcoming('u1', '2026-12-05', { updatedAt: utcMillis(1_000) });
    const database = await seeded([oneOff]);
    const wrapper = wrapperFor(database);
    const resolve = renderHook(() => useResolve(), { wrapper });
    const undo = renderHook(() => useUndoResolution(), { wrapper });

    const plan = pressPlan(oneOff);
    expect(plan.next).toEqual([]);
    const written = await act(() =>
      resolve.result.current.mutateAsync({ plans: [plan], fields: RESOLUTION_FIELDS }),
    );
    expect(await getEntry(database.client, eid('u1'))).toMatchObject({ status: 'posted' });

    const undone = await act(() => undo.result.current.mutateAsync(written.undo));
    expect(undone).toEqual({ undone: 1, refused: [] });
    expect(await getEntry(database.client, eid('u1'))).toMatchObject({ status: 'scheduled' });

    // Re-send the original stamped resolution statements (kept/delayed retry of first write).
    const firstStamp = written.undo[0]?.written[0]?.updatedAt ?? NOW;
    const replay = resolutionStatements(stampPlan(plan, firstStamp), RESOLUTION_FIELDS);
    await seedSaved(database.tracker.write('resolution:replay-no-next', replay));
    expect(await getEntry(database.client, eid('u1'))).toMatchObject({ status: 'scheduled' });
  });
});
