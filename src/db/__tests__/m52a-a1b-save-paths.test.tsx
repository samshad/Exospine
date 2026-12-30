import { seedSaved } from '@/test/seed-saved';
import {
  type AccountId,
  DEFAULT_ACCOUNT_ID,
  type Entry,
  type EntryId,
  finishScheduledSave,
  utcMillis,
} from '@/domain';
import { act, renderHook } from '@testing-library/react';
import { describe, expect, it } from 'vitest';

import { useSaveEntry } from '../hooks/use-entries';
import { useSaveGoalContribution } from '../hooks/use-goal-contribution';
import { useSaveTransfer } from '../hooks/use-transfer-writes';
import { createAccountStatements } from '../repositories/accounts-repository';
import { createEntryStatement, getEntry } from '../repositories/entries-repository';
import { insertMarkerStatement } from '../repositories/marker-statements';
import type { Database } from '../startup/start-database';
import { binAccount, binEntry, openBinDatabase } from '../testing/bin-fixture';
import { testTransfer } from '../testing/entry-fixture';
import { goalStatement, testGoal } from '../testing/goal-fixture';
import { wrapperFor } from '../testing/query-wrapper';
import { amountOf, bill, day, eid } from './schedule-fixtures';

const TODAY = day('2026-12-10');
const NOW = utcMillis(50_000);
const SAV = 'sav' as AccountId;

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

const finish = (rows: readonly Entry[], isNew: boolean) =>
  finishScheduledSave(rows, {
    isNew,
    today: TODAY,
    fallbackId: () => 'fb',
    now: NOW,
    storedWasDoneSchedule: false,
  });

const REPEAT_FIELDS = [
  'title',
  'scheduleKind',
  'dueOn',
  'repeatEvery',
  'repeatUnit',
  'seriesDay',
] as const;

const repeatMonthly = (row: Entry, title: string): Entry => ({
  ...row,
  title,
  scheduleKind: 'repeating',
  dueOn: TODAY,
  repeatEvery: 1,
  repeatUnit: 'monthly',
  seriesDay: 10,
});

describe('A1b save paths — worked-out next ids and settleSave', () => {
  it('new repeating Entry dated today writes <id>_n1', async () => {
    const database = await openBinDatabase();
    const row = bill('e1', '2026-12-10', { status: 'posted', seriesId: null });
    const plan = finish([row], true);
    const { result } = renderHook(() => useSaveEntry(), { wrapper: wrapperFor(database) });
    await act(() =>
      result.current.mutateAsync({
        isNew: true,
        entry: plan.rows[0] ?? row,
        learned: null,
        next: plan.next,
      }),
    );
    expect(await getEntry(database.client, eid('e1'))).toMatchObject({ status: 'posted' });
    expect(await getEntry(database.client, eid('e1_n1'))).toMatchObject({
      status: 'scheduled',
      dueOn: '2027-01-10',
    });
  });

  it('posted Entry made to repeat when next row is stored already: edit written, no second next row', async () => {
    const database = await openBinDatabase();
    const posted = binEntry('e2', { status: 'posted', occurredOn: TODAY, title: 'Old' });
    const existingNext = bill('e2_n1', '2027-01-25', { title: 'Keep me', seriesId: 'e2' });
    await seedSaved(
      database.tracker.write('entry:seed-e2', [
        createEntryStatement(posted),
        createEntryStatement(existingNext),
      ]),
    );
    const edited = repeatMonthly(posted, 'Now repeating');
    const plan = finish([edited], false);
    const { result } = renderHook(() => useSaveEntry(), { wrapper: wrapperFor(database) });
    await act(() =>
      result.current.mutateAsync({
        isNew: false,
        entry: plan.rows[0] ?? edited,
        learned: null,
        next: plan.next,
        fields: [...REPEAT_FIELDS, ...plan.extraFields],
      }),
    );
    expect(await getEntry(database.client, eid('e2'))).toMatchObject({
      title: 'Now repeating',
      nextOccurrenceCreated: true,
    });
    expect(await getEntry(database.client, eid('e2_n1'))).toMatchObject({
      title: 'Keep me',
      dueOn: '2027-01-25',
    });
    const ids = await database.client.query<{ id: string }>('SELECT id FROM entries ORDER BY id');
    expect(ids.map((r) => r.id)).toEqual(['e2', 'e2_n1']);
  });

  it('edit with next row when marker is older writes BOTH the edit and the next row', async () => {
    const database = await openBinDatabase();
    const posted = binEntry('e3', { status: 'posted', occurredOn: TODAY, title: 'Before' });
    await seedSaved(database.tracker.write('entry:seed-e3', [createEntryStatement(posted)]));
    await insertMarker(database, 'e3_n1', 1_000);

    const edited = repeatMonthly(posted, 'After');
    const plan = finish([edited], false);
    const { result } = renderHook(() => useSaveEntry(), { wrapper: wrapperFor(database) });
    await act(() =>
      result.current.mutateAsync({
        isNew: false,
        entry: plan.rows[0] ?? edited,
        learned: null,
        next: plan.next,
        fields: [...REPEAT_FIELDS, ...plan.extraFields],
      }),
    );
    expect(await getEntry(database.client, eid('e3'))).toMatchObject({
      title: 'After',
      nextOccurrenceCreated: true,
    });
    expect(await getEntry(database.client, eid('e3_n1'))).toMatchObject({
      status: 'scheduled',
      dueOn: '2027-01-10',
    });
  });

  it('new repeating Transfer and switch to Transfer use worked-out next ids and transferGroup', async () => {
    const database = await openBinDatabase();
    await seedSaved(
      database.tracker.write(
        'account:seed-sav',
        createAccountStatements(binAccount(SAV), null, NOW),
      ),
    );
    const { result } = renderHook(() => useSaveTransfer(), { wrapper: wrapperFor(database) });

    // 1. New repeating Transfer
    const halves = testTransfer('tr1', DEFAULT_ACCOUNT_ID, SAV, {
      status: 'posted',
      scheduleKind: 'repeating',
      occurredOn: TODAY,
      dueOn: TODAY,
      repeatEvery: 1,
      repeatUnit: 'monthly',
      seriesDay: 10,
    });
    const createdPlan = finish(halves, true);
    const [out, into] = createdPlan.rows;
    if (out === undefined || into === undefined) throw new Error('fixture');
    await act(() =>
      result.current.mutateAsync({ kind: 'create', halves: [out, into], next: createdPlan.next }),
    );
    const nextOut = await getEntry(database.client, `${out.id}_n1` as EntryId);
    const nextIn = await getEntry(database.client, `${into.id}_n1` as EntryId);
    expect(nextOut?.transferGroup).toBe('tr1_n1');
    expect(nextIn?.transferGroup).toBe('tr1_n1');

    // 2. Switch Standard Entry to repeating Transfer when older marker exists on next half
    const std = binEntry('sw1', { status: 'posted', occurredOn: TODAY, direction: 'outflow' });
    await seedSaved(database.tracker.write('entry:seed-sw1', [createEntryStatement(std)]));
    await insertMarker(database, 'sw1_n1', 1_000);
    const swOut0: Entry = {
      ...repeatMonthly(std, std.title),
      kind: 'transfer',
      transferGroup: 'swg',
    };
    const swIn0: Entry = { ...swOut0, id: eid('sw2'), direction: 'inflow', accountId: SAV };
    const swPlan = finish([swOut0, swIn0], false);
    const [swOut, swIn] = swPlan.rows;
    if (swOut === undefined || swIn === undefined) throw new Error('fixture');
    await act(() =>
      result.current.mutateAsync({
        kind: 'convert',
        updated: swOut,
        created: swIn,
        next: swPlan.next,
        fields: ['kind', 'transferGroup', ...REPEAT_FIELDS, ...swPlan.extraFields],
      }),
    );
    expect(await getEntry(database.client, eid('sw1_n1'))).toMatchObject({
      transferGroup: 'swg_n1',
      status: 'scheduled',
    });
    expect(await getEntry(database.client, eid('sw2_n1'))).toMatchObject({
      transferGroup: 'swg_n1',
      status: 'scheduled',
    });
  });

  it('recurring Goal contribution uses worked-out next id and honors older marker', async () => {
    const database = await openBinDatabase();
    const goal = testGoal({ targetAmount: amountOf(10_000) });
    await seedSaved(database.tracker.write('goal:seed', [goalStatement(goal)]));
    await insertMarker(database, 'gc1_n1', 1_000);

    const contrib = bill('gc1', '2026-12-10', {
      status: 'posted',
      direction: 'inflow',
      amount: amountOf(1_000),
      goalId: goal.id,
      seriesId: null,
    });
    const plan = finish([contrib], true);
    const { result } = renderHook(() => useSaveGoalContribution(), {
      wrapper: wrapperFor(database),
    });
    const res = await act(() =>
      result.current.mutateAsync({ goalId: goal.id, rows: plan.rows, next: plan.next }),
    );
    expect(res.goalStopped).toBe(false);
    expect(await getEntry(database.client, eid('gc1_n1'))).toMatchObject({
      status: 'scheduled',
      goalId: goal.id,
    });
  });
});
