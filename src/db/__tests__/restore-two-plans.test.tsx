import type { Entry } from '@/domain';
import { act } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { ENTRY_SELECT } from '../repositories/entry-columns';
import { type EntryRow, rowToEntry } from '../repositories/entry-row';
import { INSTALLMENTS, LOAN } from './loan-action-setup';
import { type LoanApp, openLoanApp, paid } from './undo-loan-setup';

const START = Date.parse('2026-12-19T12:00:00Z');
const MINUTE = 60_000;

beforeEach(() => {
  vi.useFakeTimers({ toFake: ['Date'], now: START });
});
afterEach(() => {
  vi.useRealTimers();
});

/** Moves the device clock: two plans made in the same millisecond cannot be told apart. */
const wait = (ms = MINUTE) => vi.setSystemTime(Date.now() + ms);

const waitingRows = async (app: LoanApp): Promise<Entry[]> => {
  const rows = await app.storage.query<EntryRow>(
    `SELECT ${ENTRY_SELECT} FROM entries WHERE status = 'scheduled' ORDER BY occurred_on, id`,
  );
  return rows.flatMap((row) => rowToEntry(row) ?? []);
};
const idsOf = (rows: readonly Entry[]) => rows.map((row) => row.id).sort();
const waitingIds = async (app: LoanApp) => idsOf(await waitingRows(app));

const respread = async (app: LoanApp) => {
  wait();
  const result = await act(() => app.hooks.current.respread.mutateAsync({ loanId: LOAN }));
  if (result.kind !== 'done') throw new Error('the Respread was refused');
  wait();
  return result;
};

/** 1,000.00 lent, with one plan of 4 x 250.00 waiting. */
async function openPlan() {
  const app = await openLoanApp([], { ...INSTALLMENTS, countedCategoryId: null });
  await respread(app);
  return { app, old: await waitingRows(app) };
}

/** The old 4 are deleted as the group `g`, and Respread made 4 new ones; `clock` moves between the two. */
async function deletedThenRespread(clock = MINUTE) {
  const { app, old } = await openPlan();
  await app.remove(...old);
  wait(clock);
  await respread(app);
  return { app, old, live: await waitingRows(app) };
}

const REFUSED = { kind: 'refused', check: { kind: 'loan-refused', reason: 'other-plan' } };

describe('old Installments beside a new plan (#663, R7a)', () => {
  it('stay in Recently Deleted on Undo', async () => {
    const { app } = await deletedThenRespread();
    const before = await app.stored();
    await expect(app.undo()).rejects.toMatchObject({ refusal: 'other-plan', items: 4 });
    expect(await app.stored()).toEqual(before);
  });

  it('stay in Recently Deleted one by one', async () => {
    const { app, old } = await deletedThenRespread();
    const before = await app.stored();
    for (const row of old) expect(await app.restoreOne(row.id)).toMatchObject(REFUSED);
    expect(await app.stored()).toEqual(before);
  });

  it('stay in Recently Deleted on Restore all', async () => {
    const { app } = await deletedThenRespread();
    const before = await app.stored();
    expect(await app.restoreAll()).toEqual({ restored: 0, kept: 4 });
    expect(await app.stored()).toEqual(before);
  });

  it('come back once the Installments that wait now are deleted, as the text says', async () => {
    const { app, old, live } = await deletedThenRespread();
    await app.removeAs('new', ...live);
    expect(await app.restoreAll()).toEqual({ restored: 4, kept: 0 });
    expect(await waitingIds(app)).toEqual(idsOf(old));
  });
});

describe('the plan that waits is the older one (#663, W1)', () => {
  it('refuses the newer Installments one by one and together', async () => {
    const { app, old, live } = await deletedThenRespread();
    await app.removeAs('new', ...live);
    await app.restoreAll();
    wait();
    for (const row of live) expect(await app.restoreOne(row.id)).toMatchObject(REFUSED);
    const itemIds = await Promise.all(live.map((row) => app.binItem(row.id)));
    expect(itemIds).toHaveLength(4);
    await expect(act(() => app.hooks.current.restoreAll.mutateAsync('new'))).resolves.toEqual({
      restored: 0,
      kept: 4,
    });
    expect(await waitingIds(app)).toEqual(idsOf(old));
  });
});

describe('the device clock was set back before the Respread (#663, W2)', () => {
  it('still refuses the old Installments, one by one and together', async () => {
    const { app, old, live } = await deletedThenRespread(-60 * MINUTE);
    expect(live[0]?.createdAt).toBeLessThan(old[0]?.createdAt ?? 0);
    for (const row of old) expect(await app.restoreOne(row.id)).toMatchObject(REFUSED);
    expect(await app.restoreAll()).toEqual({ restored: 0, kept: 4 });
    expect(await waitingIds(app)).toEqual(idsOf(live));
  });
});

describe('two deleted plans in one Restore all (#663)', () => {
  it.each(['old first', 'new first', 'mixed'])('brings the newest plan back, %s', async (order) => {
    const { app, old } = await openPlan();
    await app.removeAs('away', ...old);
    await respread(app);
    const live = await waitingRows(app);
    await app.removeAs('away', ...live);
    // The two plans again as one delete, in the order under test.
    const sets = order === 'new first' ? [live, old] : [old, live];
    const rows =
      order === 'mixed'
        ? old.flatMap((row, index) => [row, ...live.slice(index, index + 1)])
        : sets.flat();
    await app.storage.transaction([{ sql: 'DELETE FROM recently_deleted', params: [] }]);
    await app.add(...rows);
    await app.remove(...rows);
    expect(await app.restoreAll()).toEqual({ restored: 4, kept: 4 });
    expect(await waitingIds(app)).toEqual(idsOf(live));
  });

  it.each(['old first', 'new first'])(
    'brings back only the plan that is live, %s',
    async (order) => {
      const { app, old, live } = await deletedThenRespread();
      const half = live.slice(0, 2);
      await app.storage.transaction([{ sql: 'DELETE FROM recently_deleted', params: [] }]);
      await app.add(...old);
      await app.remove(...(order === 'old first' ? [...old, ...half] : [...half, ...old]));
      expect(await app.restoreAll()).toEqual({ restored: 2, kept: 4 });
      expect(await waitingIds(app)).toEqual(idsOf(live));
    },
  );
});

describe('the live rows are of two plans already (#663)', () => {
  it('does not refuse a row of one of them, one by one and together', async () => {
    const { app, old, live } = await deletedThenRespread();
    await app.storage.transaction([{ sql: 'DELETE FROM recently_deleted', params: [] }]);
    await app.add(...old);
    for (const row of [old[0], live[0]]) {
      if (row === undefined) throw new Error('fixture');
      await app.removeAs(`one-${row.id}`, row);
      expect(await app.restoreOne(row.id)).toMatchObject({ kind: 'restored' });
    }
    await app.remove(...old.slice(0, 2), ...live.slice(0, 2));
    expect(await app.restoreAll()).toEqual({ restored: 4, kept: 0 });
    expect(await waitingIds(app)).toEqual(idsOf([...old, ...live]));
  });
});

describe('known limit: the device clock was set back before an Undo (#663, W2)', () => {
  it('does not catch it, so both plans wait', async () => {
    const { app, old, live } = await deletedThenRespread(-60 * MINUTE);
    await app.undo();
    expect(await waitingIds(app)).toEqual(idsOf([...old, ...live]));
  });
});

describe('what must keep working beside the check for two plans (#663)', () => {
  it('Undo of an ordinary delete, single and bulk', async () => {
    const { app, old } = await openPlan();
    await app.remove(...old.slice(0, 1));
    await app.undo();
    await app.remove(...old);
    await app.undo();
    expect(await waitingIds(app)).toEqual(idsOf(old));
  });

  it.each([1, 3, 8])('Undo of a delete of %i on a Loan that is doubled already', async (count) => {
    const { app, old, live } = await deletedThenRespread();
    await app.storage.transaction([{ sql: 'DELETE FROM recently_deleted', params: [] }]);
    await app.add(...old);
    await app.remove(...[...old, ...live].slice(0, count));
    await app.undo();
    expect(await waitingIds(app)).toEqual(idsOf([...old, ...live]));
  });

  it('Undo of the Respread itself, and then the deleted sibling comes back', async () => {
    const { app, old } = await openPlan();
    await app.remove(...old.slice(0, 1));
    const { undo } = await respread(app);
    const undone = await act(() => app.hooks.current.undoAction.mutateAsync(undo));
    expect(undone.kind).toBe('done');
    expect(await app.restoreAll()).toEqual({ restored: 1, kept: 0 });
    expect(await waitingIds(app)).toEqual(idsOf(old));
  });

  it('a Loan that comes back whole with its rows', async () => {
    const { app, old } = await openPlan();
    await act(() => app.hooks.current.deleteLoan.mutateAsync({ loanId: LOAN }));
    expect(await waitingIds(app)).toEqual([]);
    expect(await app.restoreOne(LOAN)).toMatchObject({ kind: 'restored' });
    expect(await waitingIds(app)).toEqual(idsOf(old));
  });

  it('old rows on a Loan made Flexible since', async () => {
    const { app, old } = await openPlan();
    await app.remove(...old);
    await app.storage.transaction([
      { sql: "UPDATE loans SET plan_kind = 'flexible', installment_count = NULL", params: [] },
    ]);
    expect(await app.restoreAll()).toEqual({ restored: 4, kept: 0 });
  });

  it('a deleted payment in the same Restore counts first', async () => {
    const { app, old } = await openPlan();
    const payment = paid('pay', 25000);
    await app.add(payment);
    await app.removeAs('away', ...old);
    await respread(app);
    const live = await waitingRows(app);
    expect(live.reduce((sum, row) => sum + row.amount, 0)).toBe(75000);
    await app.storage.transaction([{ sql: 'DELETE FROM recently_deleted', params: [] }]);
    await app.add(...old.slice(0, 1));
    // Without the payment 1,000.00 is left and the old 250.00 would fit; with it, it is too much.
    await app.remove(payment, ...old.slice(0, 1));
    expect(await app.restoreAll()).toEqual({ restored: 1, kept: 1 });
    expect(await waitingIds(app)).toEqual(idsOf(live));
    expect(await app.entries()).toContain('pay');
  });

  it('Restore both refuses an old row beside the plan that comes back with the Loan', async () => {
    const { app, old, live } = await deletedThenRespread();
    await act(() => app.hooks.current.deleteLoan.mutateAsync({ loanId: LOAN }));
    const before = await app.stored();
    expect(await app.restoreBoth('loan', old[0]?.id ?? '')).toMatchObject({
      kind: 'refused',
      check: { kind: 'loan-refused', reason: 'other-plan-both' },
    });
    expect(await app.stored()).toEqual(before);
    // The way out that the words name: the Loan on its own, with its own rows.
    expect(await app.restoreOne(LOAN)).toMatchObject({ kind: 'restored' });
    expect(await waitingIds(app)).toEqual(idsOf(live));
    expect(await app.entries()).toContain('start');
    expect(await app.bin()).toEqual(idsOf(old));
  });

  it('pay, Respread, Undo of the payment, delete one, pay by hand: its Restore is too much', async () => {
    const { app, old } = await openPlan();
    const [first] = old;
    if (first === undefined) throw new Error('fixture');
    // What the payment, the Respread and the Undo leave: the old row beside a new plan of 750.00.
    await app.removeAs('away', ...old);
    await app.add(paid('pay', 25000));
    await respread(app);
    await app.storage.transaction([
      { sql: 'DELETE FROM recently_deleted', params: [] },
      { sql: "DELETE FROM entries WHERE id = 'pay'", params: [] },
    ]);
    await app.add(first);
    await app.remove(first);
    await app.add(paid('by-hand', 25000));
    expect(await app.restoreOne(first.id)).toMatchObject(REFUSED);
  });
});
