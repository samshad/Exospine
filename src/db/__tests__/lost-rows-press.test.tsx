/** The press on Installments without a Loan through its hook: also kept, answered late, or twice. */
import { type Entry, type LoanId, utcMillis } from '@/domain';
import { act, renderHook, waitFor } from '@testing-library/react';
import { describe, expect, it } from 'vitest';

import { FOUR, planLoan, planOf } from '../../domain/loans/__tests__/loan-fault-fixtures';
import type { SqlValue } from '../client/db-client';
import {
  type LateLostRows,
  type LostGroup,
  lostGroups,
  useLostLoans,
  useRemoveLostRows,
} from '../loans';
import { listLostLoans } from '../repositories/loan-faults-repository';
import { getGroupItems } from '../repositories/recently-deleted-repository';
import { restoreItemsStatements } from '../repositories/recently-deleted-restore';
import type { Database } from '../startup/start-database';
import { loanStatement } from '../testing/loan-fixture';
import { wrapperFor } from '../testing/query-wrapper';
import { entrySeed } from '../testing/seeds';
import { start as startLoans } from './forgive-respread-setup';

const lateRows = (loan: string): Entry[] =>
  planOf(2, FOUR).map((row) => ({ ...row, id: `${loan}-${row.id}` as Entry['id'], loanId: loan }));

/** The notice in one tab. `late` is what its kept presses came to. */
function page(database: Database) {
  const late: LateLostRows[] = [];
  const { result, unmount } = renderHook(
    () => ({ lost: useLostLoans().data, remove: useRemoveLostRows((one) => late.push(one)) }),
    { wrapper: wrapperFor(database) },
  );
  return {
    late,
    unmount,
    lost: () => result.current.lost,
    press: (seen: LostGroup) => result.current.remove.mutateAsync(seen),
  };
}

/** Four rows of a Loan that is gone for good, and four of one in Recently Deleted. */
async function start() {
  const s = await startLoans();
  const { db } = s;
  await db.transaction([
    ...entrySeed([...lateRows('gone'), ...lateRows('binned')]),
    {
      sql: `INSERT INTO recently_deleted (id, group_id, item_type, item_id, title, rows_json, deleted_at, created_at, updated_at)
        VALUES ('b', 'g', 'loan', 'binned', 'Loan', '{}', 1, 1, 1)`,
    },
  ]);
  const table = (name: string) =>
    db.query<Record<string, SqlValue>>(`SELECT * FROM ${name} ORDER BY id`);
  const stored = async () => ({
    entries: await table('entries'),
    loans: await table('loans'),
    bin: await table('recently_deleted'),
    markers: await table('delete_markers'),
  });
  const groups = async () => lostGroups(await listLostLoans(db));
  const seen = async (inBin = false) => {
    const group = (await groups()).find((one) => one.inBin === inBin);
    if (group === undefined) throw new Error('no such group');
    return group;
  };
  /** How many writes reach storage from now on. */
  const countWrites = () => {
    const works = db.transaction.bind(db);
    let sent = 0;
    db.transaction = (statements) => {
      sent += 1;
      return works(statements);
    };
    return () => sent;
  };
  /** Which groups still wait, and what the presses put in Recently Deleted. */
  const facts = async () => ({
    left: (await groups()).map((group) => group.inBin),
    moved: (await stored()).bin.filter((item) => item.id !== 'b').length,
  });
  return { ...s, here: page(s.database), stored, seen, countWrites, facts };
}

const MOVED = { left: [true], moved: 4 };
const UNTOUCHED = { left: [false, true], moved: 0 };

/** The Loan that was gone is stored again, or one of the rows was edited. */
const EVENTS = [
  ['the Loan is back', [loanStatement(planLoan({ id: 'gone' as LoanId }))]],
  [
    'an edit of a row',
    [{ sql: `UPDATE entries SET updated_at = updated_at + 1 WHERE id = 'gone-w-2-2027-04-10'` }],
  ],
] as const;

describe('the press on Installments without a Loan', () => {
  it('moves its own rows only, and what is lost is read again', async () => {
    const s = await start();
    await waitFor(() => {
      expect(s.here.lost()).toHaveLength(2);
    });
    expect((await act(async () => s.here.press(await s.seen()))).kind).toBe('written');
    expect(await s.facts()).toEqual(MOVED);
    await waitFor(() => {
      expect(s.here.lost()?.map((loan) => loan.loanId)).toEqual(['binned']);
    });
  });

  it('refused by a tab that may not save any more: nothing written, not kept', async () => {
    const s = await start();
    const [seen, before] = [await s.seen(), await s.stored()];
    s.database.tracker.stop();
    await act(() => expect(s.here.press(seen)).rejects.toThrow('open in another tab'));
    expect(await s.stored()).toEqual(before);
    expect(s.here.late).toEqual([]);
  });

  it('waits, and lands later; the press on the other group waits beside it', async () => {
    const s = await start();
    const [gone, binned] = [await s.seen(), await s.seen(true)];
    await s.keep(() => s.here.press(gone));
    await s.keep(() => s.here.press(binned));
    await s.flush();
    expect(await s.facts()).toEqual({ left: [], moved: 8 });
    expect(s.here.late.map((one) => one.kind)).toEqual(['written', 'written']);
    expect(s.unsaved()).toBe(0);
  });

  it.each(EVENTS)(
    'waits, and after %s writes nothing and is not planned again',
    async (_n, sql) => {
      const s = await start();
      const seen = await s.seen();
      await s.keep(() => s.here.press(seen));
      await s.meanwhile(...sql);
      const before = await s.stored();
      const writes = s.countWrites();
      await s.flush();
      expect(await s.stored()).toEqual(before);
      expect(writes()).toBe(1);
      expect(s.here.late).toEqual([{ kind: 'changed' }]);
      expect(s.unsaved()).toBe(0);
    },
  );

  it.each(EVENTS)('%s lands while it is written: nothing written, "changed"', async (_n, sql) => {
    const s = await start();
    const seen = await s.seen();
    const works = s.db.transaction.bind(s.db);
    s.db.transaction = async (statements) => {
      s.db.transaction = works;
      await works([...sql]);
      await works(statements);
    };
    expect(await act(() => s.here.press(seen))).toEqual({ kind: 'changed' });
    expect((await s.facts()).moved).toBe(0);
    expect(s.unsaved()).toBe(0);
  });

  it('answer lost: the same press again finds its rows gone and writes nothing', async () => {
    const s = await start();
    const seen = await s.seen();
    await s.loseAnswer(() => s.here.press(seen));
    const after = await s.stored();
    expect(await s.facts()).toEqual(MOVED);
    const writes = s.countWrites();
    const again = await act(() => s.here.press(seen));
    expect(again.kind).toBe('written');
    expect(writes()).toBe(0);
    await s.flush();
    expect(await s.stored()).toEqual(after);
    expect(s.here.late).toEqual([again]);
    expect(s.unsaved()).toBe(0);
  });

  it('answer lost, rows restored, then sent again: nothing written, and a new press works', async () => {
    const s = await start();
    const seen = await s.seen();
    await s.loseAnswer(() => s.here.press(seen));
    const group = String((await s.stored()).bin.find((item) => item.id !== 'b')?.group_id);
    const restore = await getGroupItems(s.db, group);
    expect(restore).toHaveLength(4);
    await s.meanwhile(...restoreItemsStatements(restore, utcMillis(Date.now() + 1)));
    const before = await s.stored();
    await s.flush();
    expect(await s.stored()).toEqual(before);
    const anew = await act(async () => s.here.press(await s.seen()));
    expect(anew.kind === 'written' && anew.groupId !== group).toBe(true);
    expect(await s.facts()).toEqual(MOVED);
  });

  it('pressed twice at once: moved once, and both say the same', async () => {
    const s = await start();
    const seen = await s.seen();
    const [one, two] = await act(() => Promise.all([s.here.press(seen), s.here.press(seen)]));
    expect(await s.facts()).toEqual(MOVED);
    expect(one.kind).toBe('written');
    expect(two).toEqual(one);
  });

  it('pressed again while the first waits, also on a page opened anew: once', async () => {
    const s = await start();
    const seen = await s.seen();
    await s.keep(() => s.here.press(seen));
    await s.keep(() => s.here.press(seen));
    s.here.unmount();
    const anew = page(s.database);
    await s.keep(() => anew.press(seen));
    await s.flush();
    expect(await s.facts()).toEqual(MOVED);
    expect(anew.late.map((one) => one.kind)).toEqual(['written']);
  });

  it('the app closes while it waits: all is as it was, and the next start says so', async () => {
    const s = await start();
    const [seen, before] = [await s.seen(), await s.stored()];
    s.disk.failing = true;
    await act(() => expect(s.here.press(seen)).rejects.toThrow('Not saved yet'));
    await act(() => s.handOver());
    s.disk.failing = false;
    await s.flush();
    expect(await s.stored()).toEqual(before);
    expect(await s.facts()).toEqual(UNTOUCHED);
    expect(await s.lostAtNextStart()).toBe(1);
  });

  it('no rows found any more: nothing written', async () => {
    const s = await start();
    const seen = await s.seen();
    await s.meanwhile({ sql: `DELETE FROM entries WHERE loan_id IN ('gone', 'binned')` });
    const writes = s.countWrites();
    expect(await act(() => s.here.press(seen))).toEqual({ kind: 'nothing-to-mend' });
    expect(writes()).toBe(0);
  });
});
