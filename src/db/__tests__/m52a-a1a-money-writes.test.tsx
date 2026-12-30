import { seedSaved } from '@/test/seed-saved';
import {
  type AccountId,
  DEFAULT_ACCOUNT_ID,
  type Entry,
  type EntryId,
  planResolution,
  RESOLUTION_FIELDS,
  utcMillis,
} from '@/domain';
import { act, renderHook } from '@testing-library/react';
import { describe, expect, it } from 'vitest';

import { useResolve, useUndoResolution } from '../hooks/use-resolution-writes';
import { createAccountStatements } from '../repositories/accounts-repository';
import { getEntry } from '../repositories/entries-repository';
import { resolutionStatements, stampPlan } from '../repositories/schedule-statements';
import { binAccount, markerRows } from '../testing/bin-fixture';
import { testTransfer } from '../testing/entry-fixture';
import { goalStatement, testGoal } from '../testing/goal-fixture';
import { wrapperFor } from '../testing/query-wrapper';
import { amountOf, bill, day, eid } from './schedule-fixtures';
import { openRefusing } from './shared-key-setup';

const TODAY = day('2026-12-10');
const NOW = utcMillis(50_000);
const SAV = 'sav' as AccountId;

const planPay = (rows: readonly Entry[]) =>
  planResolution(rows, {
    action: 'pay',
    paidOn: TODAY,
    amount: null,
    fromNowOn: false,
    fallbackId: () => 'fb',
    stamp: 'now',
    now: NOW,
  });

const entryIds = async (app: Awaited<ReturnType<typeof openRefusing>>) =>
  (await app.database.client.query<{ id: string }>('SELECT id FROM entries ORDER BY id')).map(
    (r) => r.id,
  );

describe('A1a one-Device money-write cases', () => {
  it('storage refuses then recovers: same ids and stamps, one payment and one next', async () => {
    const app = await openRefusing();
    const row = bill('b1', '2026-12-05', { updatedAt: utcMillis(1_000) });
    await seedSaved(app.seed([row]));
    const { result } = renderHook(() => useResolve(), { wrapper: wrapperFor(app.database) });
    app.disk.refuse = 1;
    await app.kept(() =>
      result.current.mutateAsync({ plans: [planPay([row])], fields: RESOLUTION_FIELDS }),
    );
    expect(await getEntry(app.database.client, eid('b1'))).toMatchObject({ status: 'scheduled' });
    await app.recover();
    expect(await entryIds(app)).toEqual(['b1', 'b1_n1']);
    expect(await getEntry(app.database.client, eid('b1'))).toMatchObject({ status: 'posted' });
    expect(await getEntry(app.database.client, eid('b1_n1'))).toMatchObject({
      status: 'scheduled',
    });
  });

  it('answer lost and write sent again: nothing written twice', async () => {
    const app = await openRefusing();
    const row = bill('b1', '2026-12-05', { updatedAt: utcMillis(1_000) });
    await seedSaved(app.seed([row]));
    const stmts = resolutionStatements(stampPlan(planPay([row]), NOW), RESOLUTION_FIELDS);
    await seedSaved(app.database.tracker.write('resolution:1', stmts));
    await seedSaved(app.database.tracker.write('resolution:2', stmts));
    expect(await entryIds(app)).toEqual(['b1', 'b1_n1']);
    expect(await getEntry(app.database.client, eid('b1'))).toMatchObject({ status: 'posted' });
  });

  it('Pay -> Undo -> pay again -> Undo: pays again without silent nothing, replay does nothing, second Undo leaves newest marker', async () => {
    const app = await openRefusing();
    const row = bill('b1', '2026-12-05', { updatedAt: utcMillis(1_000) });
    await seedSaved(app.seed([row]));
    const wrapper = wrapperFor(app.database);
    const resolve = renderHook(() => useResolve(), { wrapper });
    const undo = renderHook(() => useUndoResolution(), { wrapper });

    const first = await act(() =>
      resolve.result.current.mutateAsync({ plans: [planPay([row])], fields: RESOLUTION_FIELDS }),
    );
    expect(await entryIds(app)).toEqual(['b1', 'b1_n1']);

    expect(await act(() => undo.result.current.mutateAsync(first.undo))).toEqual({
      undone: 1,
      refused: [],
    });
    const firstMarkerAt = (await markerRows(app.database, 'entries'))[0]?.deleted_at ?? 0;

    // Replay first write after Undo -> does nothing.
    const firstStamp = first.undo[0]?.written[0]?.updatedAt ?? NOW;
    await seedSaved(
      app.database.tracker.write(
        'resolution:replay',
        resolutionStatements(stampPlan(planPay([row]), firstStamp), RESOLUTION_FIELDS),
      ),
    );
    expect(await entryIds(app)).toEqual(['b1']);
    expect(await getEntry(app.database.client, eid('b1'))).toMatchObject({ status: 'scheduled' });

    // Pay again -> succeeds with 1 payment and 1 next (no silent nothing).
    const fresh = await getEntry(app.database.client, eid('b1'));
    if (fresh === null) throw new Error('missing');
    const second = await act(() =>
      resolve.result.current.mutateAsync({ plans: [planPay([fresh])], fields: RESOLUTION_FIELDS }),
    );
    expect(await entryIds(app)).toEqual(['b1', 'b1_n1']);

    // Undo again -> first state, newest marker >= firstMarkerAt.
    expect(await act(() => undo.result.current.mutateAsync(second.undo))).toEqual({
      undone: 1,
      refused: [],
    });
    expect(await entryIds(app)).toEqual(['b1']);
    expect(await getEntry(app.database.client, eid('b1'))).toMatchObject({ status: 'scheduled' });
    const newest = Math.max(
      ...(await markerRows(app.database, 'entries')).map((m) => m.deleted_at),
    );
    expect(newest).toBeGreaterThanOrEqual(firstMarkerAt);
  });

  it('Transfer makes both halves and both next halves under one new group tg_n1', async () => {
    const app = await openRefusing();
    await seedSaved(
      app.database.tracker.write(
        'account:seed-sav',
        createAccountStatements(binAccount(SAV), null, NOW),
      ),
    );
    const [out, into] = testTransfer('tg', DEFAULT_ACCOUNT_ID, SAV, {
      status: 'scheduled',
      scheduleKind: 'repeating',
      occurredOn: day('2026-12-05'),
      dueOn: day('2026-12-05'),
      repeatEvery: 1,
      repeatUnit: 'monthly',
      seriesId: 'tg',
      seriesDay: 5,
    });
    await seedSaved(app.seed([out, into]));
    const { result } = renderHook(() => useResolve(), { wrapper: wrapperFor(app.database) });
    await act(() =>
      result.current.mutateAsync({ plans: [planPay([out, into])], fields: RESOLUTION_FIELDS }),
    );
    const nextOut = await getEntry(app.database.client, `${out.id}_n1` as EntryId);
    const nextIn = await getEntry(app.database.client, `${into.id}_n1` as EntryId);
    expect(nextOut).toMatchObject({ transferGroup: 'tg_n1', status: 'scheduled' });
    for (const id of [out.id, into.id]) {
      expect(await getEntry(app.database.client, id)).toMatchObject({
        status: 'posted',
        amount: 1200,
        transferGroup: 'tg',
      });
    }
    expect(nextIn).toMatchObject({ transferGroup: 'tg_n1', status: 'scheduled' });
  });

  it('Goal reached creates no next row', async () => {
    const app = await openRefusing();
    const goal = testGoal({ targetAmount: amountOf(1200) });
    await seedSaved(app.database.tracker.write('goal:seed', [goalStatement(goal)]));
    const contrib = bill('g1', '2026-12-05', {
      direction: 'inflow',
      amount: amountOf(1200),
      goalId: goal.id,
    });
    await seedSaved(app.seed([contrib]));
    const { result } = renderHook(() => useResolve(), { wrapper: wrapperFor(app.database) });
    await act(() =>
      result.current.mutateAsync({ plans: [planPay([contrib])], fields: RESOLUTION_FIELDS }),
    );
    expect(await getEntry(app.database.client, eid('g1'))).toMatchObject({ status: 'posted' });
    expect(await getEntry(app.database.client, eid('g1_n1'))).toBeNull();
  });
});
