/** The press on a doubled Loan through its hook: also kept, answered late, or pressed twice. */
import { utcMillis } from '@/domain';
import { act } from '@testing-library/react';
import { describe, expect, it } from 'vitest';

import { getGroupItems } from '../repositories/recently-deleted-repository';
import { restoreItemsStatements } from '../repositories/recently-deleted-restore';
import { CASES, EVENTS, expectRepaired, expectShown, start } from './loan-repair-hook-setup';

describe.each(CASES)('the press, %s', (_case, rows) => {
  it('is written, and the Loan, its rows and the fault are read again', async () => {
    const s = await start(rows);
    await expectShown(s, rows.length + 1, 'doubled');
    const undo = await s.pressed();
    await expectRepaired(s, rows);
    expect(undo.rowsGone).toHaveLength(4);
    await expectShown(s, rows.length - 3, null);
    expect(s.here.shown().loan?.installmentCount).toBe(rows.length === 8 ? 4 : 8);
  });

  it('refused by a tab that may not save any more: nothing written, not kept', async () => {
    const s = await start(rows);
    const [seen, before] = [await s.seen(), await s.stored()];
    s.database.tracker.stop();
    await act(() => expect(s.here.press(seen)).rejects.toThrow('open in another tab'));
    expect(await s.stored()).toEqual(before);
    expect(s.here.late).toEqual([]);
  });

  it('waits, and lands later when nothing changed', async () => {
    const s = await start(rows);
    const seen = await s.seen();
    await expectShown(s, rows.length + 1, 'doubled');
    await s.keep(() => s.here.press(seen));
    expect(s.here.late).toEqual([]);
    await s.flush();
    await expectRepaired(s, rows);
    expect(s.here.late).toMatchObject([{ kind: 'written', undo: { rowsGone: { length: 4 } } }]);
    expect(s.unsaved()).toBe(0);
    await expectShown(s, rows.length - 3, null);
  });

  it.each(EVENTS)(
    'waits, and after %s writes nothing and is not planned again',
    async (_n, sql) => {
      const s = await start(rows);
      const seen = await s.seen();
      await s.keep(() => s.here.press(seen));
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

  it.each(EVENTS)('%s lands while it is written: nothing written, "changed"', async (_n, sql) => {
    const s = await start(rows);
    const seen = await s.seen();
    const works = s.db.transaction.bind(s.db);
    s.db.transaction = async (statements) => {
      s.db.transaction = works;
      await works([{ sql }]);
      await works(statements);
    };
    expect(await act(() => s.here.press(seen))).toEqual({ kind: 'changed' });
    expect(await s.facts()).toEqual({ rows: rows.length + 1, bin: 0, count: 4 });
    expect(s.unsaved()).toBe(0);
  });

  it('answer lost: the same press again finds its rows gone and writes nothing', async () => {
    const s = await start(rows);
    const seen = await s.seen();
    await s.loseAnswer(() => s.here.press(seen));
    const after = await s.stored();
    const writes = s.countWrites();
    const again = await act(() => s.here.press(seen));
    expect(again).toMatchObject({ kind: 'written', undo: { groupId: after.bin[0]?.group_id } });
    expect(writes()).toBe(0);
    await s.flush();
    expect(await s.stored()).toEqual(after);
    expect(s.here.late).toEqual([again]);
    expect(s.unsaved()).toBe(0);
  });

  it('answer lost, rows restored, then sent again: nothing written', async () => {
    const s = await start(rows);
    const seen = await s.seen();
    await s.loseAnswer(() => s.here.press(seen));
    const restore = await getGroupItems(s.db, String((await s.stored()).bin[0]?.group_id));
    await s.meanwhile(...restoreItemsStatements(restore, utcMillis(Date.now() + 1)));
    const before = await s.stored();
    await s.flush();
    expect(await s.stored()).toEqual(before);
    // A new press on the restored rows is a new one, with a group of its own.
    const undo = await s.pressed();
    expect(undo.groupId).not.toBe(restore[0]?.groupId);
    expect((await s.stored()).bin.every((item) => item.group_id === undo.groupId)).toBe(true);
  });

  it('pressed twice at once: removed once, and both say the same', async () => {
    const s = await start(rows);
    const seen = await s.seen();
    const [one, two] = await act(() => Promise.all([s.here.press(seen), s.here.press(seen)]));
    await expectRepaired(s, rows);
    expect(one.kind).toBe('written');
    expect(two).toEqual(one);
    expect(s.unsaved()).toBe(0);
  });

  it('pressed again while the first waits, also on a page opened anew: once', async () => {
    const s = await start(rows);
    const seen = await s.seen();
    await s.keep(() => s.here.press(seen));
    await s.keep(() => s.here.press(seen));
    s.here.unmount();
    const anew = s.page(s.database);
    await s.keep(() => anew.press(seen));
    await s.flush();
    await expectRepaired(s, rows);
    expect(s.here.late).toEqual([]);
    expect(anew.late).toMatchObject([{ kind: 'written' }]);
  });

  it('the app closes while it waits: the Loan is as it was, and the next start says so', async () => {
    const s = await start(rows);
    const [seen, before] = [await s.seen(), await s.stored()];
    s.disk.failing = true;
    await act(() => expect(s.here.press(seen)).rejects.toThrow('Not saved yet'));
    await act(() => s.handOver());
    s.disk.failing = false;
    await s.flush();
    expect(await s.stored()).toEqual(before);
    expect(await s.lostAtNextStart()).toBe(1);
    await expectShown({ ...s, here: s.page(await s.tab()) }, rows.length + 1, 'doubled');
  });

  it('the app closes after a payment held the kept press back: the next start tells of it', async () => {
    const s = await start(rows);
    const seen = await s.seen();
    await s.keep(() => s.here.press(seen));
    await s.meanwhile({ sql: EVENTS[0]?.[1] ?? '' });
    await act(() => s.handOver());
    expect(await s.facts()).toEqual({ rows: rows.length + 1, bin: 0, count: 4 });
    expect(await s.lostAtNextStart()).toBe(1);
  });

  it('on a Loan that is whole already: nothing to mend, and the page shows it', async () => {
    const s = await start(rows);
    const seen = await s.seen();
    await expectShown(s, rows.length + 1, 'doubled');
    const other = s.page(await s.tab());
    await act(() => other.press(seen));
    const before = await s.stored();
    expect(await act(() => s.here.press(seen))).toEqual({ kind: 'nothing-to-mend' });
    expect(await s.stored()).toEqual(before);
    await expectShown(s, rows.length - 3, null);
  });
});
