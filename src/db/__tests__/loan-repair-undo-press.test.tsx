/** The Undo of the press on a doubled Loan through its hook: also kept, answered late, or pressed twice. */
import { act } from '@testing-library/react';
import { describe, expect, it } from 'vitest';

import { CASES, EVENTS, expectRepaired, expectShown, start } from './loan-repair-hook-setup';

describe.each(CASES)('the Undo of the press, %s', (_case, rows) => {
  const doubled = { rows: rows.length + 1, bin: 0, count: 4 };

  async function repaired() {
    const s = await start(rows);
    return { ...s, needed: await s.pressed() };
  }

  it('puts the rows and the terms back, and the page reads them again', async () => {
    const s = await repaired();
    await expectShown(s, rows.length - 3, null);
    expect(await act(() => s.here.undo(s.needed))).toEqual({ kind: 'undone' });
    expect(await s.facts()).toEqual(doubled);
    await expectShown(s, rows.length + 1, 'doubled');
    expect(s.here.shown().loan?.installmentCount).toBe(4);
  });

  // As with a Backup from a device whose clock runs ahead: the press comes before those stamps.
  it('puts them back too when the rows that stay are stamped later than now', async () => {
    const s = await start(rows);
    const later = String(Date.now() + 600_000);
    await s.meanwhile({ sql: `UPDATE entries SET updated_at = ${later} WHERE id LIKE 'w-1-%'` });
    const before = await s.stored();
    const needed = await s.pressed();
    await expectRepaired(s, rows);
    expect(await act(() => s.here.undo(needed))).toEqual({ kind: 'undone' });
    expect(await s.facts()).toEqual(doubled);
    const gone = new Set<unknown>(needed.rowsGone.map(({ id }) => id));
    const kept = (entries: typeof before.entries) => entries.filter((row) => !gone.has(row.id));
    expect(kept((await s.stored()).entries)).toEqual(kept(before.entries));
  });

  it('refused by a tab that may not save any more: nothing written, not kept', async () => {
    const s = await repaired();
    s.database.tracker.stop();
    await act(() => expect(s.here.undo(s.needed)).rejects.toThrow('open in another tab'));
    await expectRepaired(s, rows);
    expect(s.here.late).toEqual([]);
  });

  it('waits, and lands later when nothing changed', async () => {
    const s = await repaired();
    await s.keep(() => s.here.undo(s.needed));
    await expectRepaired(s, rows);
    await s.flush();
    expect(await s.facts()).toEqual(doubled);
    expect(s.here.late).toEqual([{ kind: 'undone' }]);
    expect(s.unsaved()).toBe(0);
    await expectShown(s, rows.length + 1, 'doubled');
  });

  it.each(EVENTS)(
    'waits, and after %s writes nothing and is not planned again',
    async (_n, sql) => {
      const s = await repaired();
      await s.keep(() => s.here.undo(s.needed));
      await s.meanwhile({ sql });
      const before = await s.stored();
      const writes = s.countWrites();
      await s.flush();
      expect(await s.stored()).toEqual(before);
      expect(writes()).toBe(1);
      expect(s.here.late).toEqual([{ kind: 'changed' }]);
      expect(s.unsaved()).toBe(0);
    },
  );

  it.each(EVENTS)('%s came right after the press: "changed", nothing written', async (_n, sql) => {
    const s = await repaired();
    await s.meanwhile({ sql });
    const before = await s.stored();
    const writes = s.countWrites();
    expect(await act(() => s.here.undo(s.needed))).toEqual({ kind: 'changed' });
    expect(await s.stored()).toEqual(before);
    expect(writes()).toBe(0);
  });

  it('answer lost: done, and the second send writes nothing', async () => {
    const s = await repaired();
    await s.loseAnswer(() => s.here.undo(s.needed));
    const after = await s.stored();
    await s.flush();
    expect(await s.stored()).toEqual(after);
    expect(await s.facts()).toEqual(doubled);
    expect(s.here.late).toEqual([{ kind: 'undone' }]);
    expect(s.unsaved()).toBe(0);
  });

  it('pressed twice at once: back once, and both say so', async () => {
    const s = await repaired();
    const both = await act(() => Promise.all([s.here.undo(s.needed), s.here.undo(s.needed)]));
    expect(both).toEqual([{ kind: 'undone' }, { kind: 'undone' }]);
    expect(await s.facts()).toEqual(doubled);
  });

  it('the app closes while it waits: the rows stay in Recently Deleted', async () => {
    const s = await repaired();
    s.disk.failing = true;
    await act(() => expect(s.here.undo(s.needed)).rejects.toThrow('Not saved yet'));
    await act(() => s.handOver());
    s.disk.failing = false;
    await s.flush();
    await expectRepaired(s, rows);
    expect(await s.lostAtNextStart()).toBe(1);
  });

  it('the app closes after a payment held the kept Undo back: the next start tells of it', async () => {
    const s = await repaired();
    await s.keep(() => s.here.undo(s.needed));
    await s.meanwhile({ sql: EVENTS[0]?.[1] ?? '' });
    await act(() => s.handOver());
    await expectRepaired(s, rows);
    expect(await s.lostAtNextStart()).toBe(1);
  });

  it('answered, but nothing was written and nothing changed: not saved, and it can be tried again', async () => {
    const s = await repaired();
    const works = s.db.transaction.bind(s.db);
    s.db.transaction = () => Promise.resolve();
    expect(await act(() => s.here.undo(s.needed))).toEqual({ kind: 'not-saved' });
    s.db.transaction = works;
    await expectRepaired(s, rows);
    expect(await act(() => s.here.undo(s.needed))).toEqual({ kind: 'undone' });
  });

  it('another tab undoes it between the check and the plan: done', async () => {
    const s = await repaired();
    const other = s.page(await s.tab());
    const reads = s.db.query.bind(s.db);
    let done = false;
    s.db.query = async (sql, params) => {
      // The first read of the bin items comes after the check of the state.
      if (!done && /SELECT[^(]*FROM recently_deleted/.test(sql)) {
        done = true;
        await other.undo(s.needed);
      }
      return reads(sql, params);
    };
    expect(await act(() => s.here.undo(s.needed))).toEqual({ kind: 'undone' });
    expect(done).toBe(true);
    expect(await s.facts()).toEqual(doubled);
  });
});
