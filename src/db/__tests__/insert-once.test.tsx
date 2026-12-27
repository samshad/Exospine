/** A save that was written but whose answer got lost is sent again, and adds nothing (#663). */
import {
  type AccountId,
  buildDeleteBundle,
  DEFAULT_ACCOUNT_ID,
  type CategoryId,
  type Entry,
  planResolution,
  RESOLUTION_FIELDS,
  type SavedTitle,
  type SavedTitleId,
  undoOf,
  utcMillis,
} from '@/domain';
import { act, renderHook } from '@testing-library/react';
import { afterEach, describe, expect, it } from 'vitest';

import type { DbClient, Statement } from '../client/db-client';
import { useCopyEntry } from '../hooks/use-copy-writes';
import { useDeleteEntry, useUndoGroup } from '../hooks/use-delete-writes';
import { useSaveEntry } from '../hooks/use-entries';
import { useResolve } from '../hooks/use-resolution-writes';
import { useSaveTransfer } from '../hooks/use-transfer-writes';
import { createEntryStatement, getEntry } from '../repositories/entries-repository';
import { deleteBundleStatements } from '../repositories/recently-deleted-repository';
import { deleteSavedTitleStatements } from '../repositories/saved-titles-repository';
import { stampPlan, undoResolutionStatements } from '../repositories/schedule-statements';
import type { Database } from '../startup/start-database';
import { binEntry, openBinDatabase } from '../testing/bin-fixture';
import { testTransfer } from '../testing/entry-fixture';
import { createMemoryClient } from '../testing/memory-client';
import { wrapperFor } from '../testing/query-wrapper';
import { bill, day, eid } from './schedule-fixtures';

const SAVINGS = 'savings' as AccountId;
const LATER = utcMillis(9000);

const open: Database[] = [];
afterEach(() => {
  for (const database of open.splice(0)) database.tracker.stop();
});

async function start(...seeds: Entry[]) {
  const db: DbClient = await createMemoryClient();
  const disk = { losesNext: false, sent: [] as number[] };
  const database = await openBinDatabase(() =>
    Promise.resolve({
      ...db,
      query: (sql, params) => db.query(sql, params),
      transaction: async (statements: readonly Statement[]) => {
        const { losesNext } = disk;
        disk.losesNext = false;
        disk.sent.push(statements.length);
        await db.transaction(statements);
        if (losesNext) throw new Error('answer lost');
      },
    }),
  );
  open.push(database);
  if (seeds.length > 0) await db.transaction(seeds.map(createEntryStatement));
  const { result } = renderHook(
    () => ({
      entry: useSaveEntry(),
      transfer: useSaveTransfer(),
      copy: useCopyEntry(),
      resolve: useResolve(),
      remove: useDeleteEntry(),
      undo: useUndoGroup(),
    }),
    { wrapper: wrapperFor(database) },
  );
  return {
    db,
    hooks: () => result.current,
    /** Written, answer lost, `between` happens elsewhere, sent again: nothing may stay unsaved. */
    twice: async (press: () => Promise<unknown>, between: readonly Statement[] = []) => {
      disk.losesNext = true;
      await act(() => expect(press()).rejects.toThrow('Not saved yet'));
      if (between.length > 0) await db.transaction(between);
      const sent = disk.sent.length;
      await act(() => database.tracker.flush());
      expect(disk.sent).toHaveLength(sent + 1);
      expect(database.tracker.getState().unsavedCount).toBe(0);
    },
    rows: async () =>
      (
        await db.query<{ id: string; amount: number; title: string }>(
          'SELECT id, amount, title FROM entries ORDER BY id',
        )
      ).map((row) => `${row.id} ${String(row.amount)} ${row.title}`.trim()),
    titles: async () =>
      (await db.query<{ pattern: string }>('SELECT pattern FROM saved_titles')).map(
        (row) => row.pattern,
      ),
  };
}

const deleted = (entry: Entry) =>
  deleteBundleStatements(
    buildDeleteBundle([{ type: 'entry', entry, categoryName: null }], LATER, 'g'),
  );
const deletedPair = (halves: readonly [Entry, Entry]) =>
  deleteBundleStatements(
    buildDeleteBundle([{ type: 'transfer', halves, fromName: 'A', toName: 'B' }], LATER, 'g'),
  );
const retitled = (id: string): Statement => ({
  sql: "UPDATE entries SET title = 'mine', updated_at = updated_at + 1 WHERE id = ?",
  params: [id],
});

const title: SavedTitle = {
  id: 'rule' as SavedTitleId,
  pattern: 'Star',
  matchMode: 'contains',
  categoryId: 'cat-groceries' as CategoryId,
  subcategoryId: null,
  sortOrder: 0,
  createdAt: utcMillis(5),
};
const renamed: Statement = {
  sql: "UPDATE saved_titles SET pattern = 'Moon' WHERE id = 'rule'",
};

const a = binEntry('a');
const next = binEntry('b', { status: 'scheduled', dueOn: day('2027-01-12') });
const plain = { entry: a, next: [], learned: null, isNew: true } as const;
const pair = testTransfer('t', DEFAULT_ACCOUNT_ID, SAVINGS);
const nextPair = testTransfer('u', DEFAULT_ACCOUNT_ID, SAVINGS, { status: 'scheduled' });
const PAIR = ['t-in 1200', 't-out 1200'];
const NEXT_PAIR = ['u-in 1200', 'u-out 1200'];

describe('a new Entry, sent again', () => {
  it('is stored once', async () => {
    const s = await start();
    await s.twice(() => s.hooks().entry.mutateAsync(plain));
    expect(await s.rows()).toEqual(['a 1200']);
  });

  it('with a Repeat: it and its next occurrence are stored once', async () => {
    const s = await start();
    await s.twice(() => s.hooks().entry.mutateAsync({ ...plain, next: [next] }));
    expect(await s.rows()).toEqual(['a 1200', 'b 1200']);
  });

  it.each([
    ['the Entry', a, 'b 1200'],
    ['the next occurrence', next, 'a 1200'],
  ])('deleted in between, %s stays deleted and the other stays', async (_what, gone, left) => {
    const s = await start();
    await s.twice(() => s.hooks().entry.mutateAsync({ ...plain, next: [next] }), deleted(gone));
    expect(await s.rows()).toEqual([left]);
  });

  it('changed in between, it keeps the change', async () => {
    const s = await start();
    await s.twice(() => s.hooks().entry.mutateAsync(plain), [retitled('a')]);
    expect(await s.rows()).toEqual(['a 1200 mine']);
  });

  it('comes back by Undo after a delete', async () => {
    const s = await start();
    await s.twice(() => s.hooks().entry.mutateAsync(plain));
    const group = await act(() => s.hooks().remove.mutateAsync({ entry: a, categoryName: null }));
    expect(await s.rows()).toEqual([]);
    await act(() => s.hooks().undo.mutateAsync(group));
    expect(await s.rows()).toEqual(['a 1200']);
  });

  it('as a copy to another Account, is stored once and stays deleted', async () => {
    const s = await start();
    await s.twice(() => s.hooks().copy.mutateAsync(a));
    expect(await s.rows()).toEqual(['a 1200']);
    await s.twice(() => s.hooks().copy.mutateAsync(next), deleted(next));
    expect(await s.rows()).toEqual(['a 1200']);
  });
});

describe('a learned Saved Title, sent again', () => {
  const learning = { ...plain, learned: { action: 'create', title } } as const;

  it.each([
    ['nothing in between', [], ['Star']],
    ['renamed in between', [renamed], ['Moon']],
    ['deleted in between', deleteSavedTitleStatements(title.id, LATER), []],
  ])('%s', async (_what, between, titles) => {
    const s = await start();
    await s.twice(() => s.hooks().entry.mutateAsync(learning), between);
    expect(await s.titles()).toEqual(titles);
    expect(await s.rows()).toEqual(['a 1200']);
  });

  it('of an edit, renamed in between, keeps the new name', async () => {
    const s = await start(a);
    const edit = { ...learning, isNew: false, fields: ['title'] } as const;
    await s.twice(() => s.hooks().entry.mutateAsync(edit), [renamed]);
    expect(await s.titles()).toEqual(['Moon']);
  });

  it('that a new Entry changes keeps a later name', async () => {
    const s = await start(next);
    await act(() => s.hooks().entry.mutateAsync(learning));
    const changed = { action: 'update', title: { ...title, pattern: 'Sun' } } as const;
    const second = { ...plain, entry: binEntry('c'), learned: changed };
    await s.twice(() => s.hooks().entry.mutateAsync(second), [renamed]);
    expect(await s.titles()).toEqual(['Moon']);
  });
});

describe('an edit that makes a next occurrence, sent again', () => {
  it('keeps what was changed in between', async () => {
    const s = await start(a);
    const input = { entry: { ...a, title: 'edit' }, next: [next], learned: null } as const;
    const edit = { ...input, isNew: false, fields: ['title'] } as const;
    await s.twice(() => s.hooks().entry.mutateAsync(edit));
    expect(await s.rows()).toEqual(['a 1200 edit', 'b 1200']);
    const third = { ...edit, next: [binEntry('c')] };
    await s.twice(() => s.hooks().entry.mutateAsync(third), [retitled('a')]);
    expect(await s.rows()).toEqual(['a 1200 mine', 'b 1200', 'c 1200']);
  });

  it('of a Transfer: both halves keep it', async () => {
    const s = await start(...pair);
    const [out, into] = pair;
    const halves = [
      { ...out, title: 'edit' },
      { ...into, title: 'edit' },
    ] as const;
    await s.twice(
      () =>
        s.hooks().transfer.mutateAsync({ kind: 'edit', halves, next: nextPair, fields: ['title'] }),
      [retitled('t-out'), retitled('t-in')],
    );
    expect(await s.rows()).toEqual([...PAIR.map((row) => `${row} mine`), ...NEXT_PAIR]);
  });
});

describe('a new Transfer, sent again', () => {
  const create = { kind: 'create', halves: pair, next: nextPair } as const;

  it.each([
    ['nothing in between: both halves once', [], [...PAIR, ...NEXT_PAIR]],
    ['deleted in between: neither half comes back', deletedPair(pair), NEXT_PAIR],
    ['its next one deleted in between', deletedPair(nextPair), PAIR],
    [
      'changed in between',
      [retitled('t-in'), retitled('t-out')],
      [...PAIR.map((row) => `${row} mine`), ...NEXT_PAIR],
    ],
  ])('%s', async (_what, between, rows) => {
    const s = await start();
    await s.twice(() => s.hooks().transfer.mutateAsync(create), between);
    expect(await s.rows()).toEqual(rows);
  });
});

describe('an Entry made a Transfer, sent again', () => {
  const [updated, created] = pair;
  const old = binEntry(updated.id);
  const convert = {
    kind: 'convert',
    updated,
    created,
    next: nextPair,
    fields: ['kind', 'transferGroup', 'accountId', 'categoryId', 'title'],
  } as const;

  it.each([
    ['nothing in between', [], [...PAIR, ...NEXT_PAIR]],
    ['deleted in between', deletedPair(pair), NEXT_PAIR],
    [
      'changed in between: both halves keep it',
      [retitled('t-in'), retitled('t-out')],
      [...PAIR.map((row) => `${row} mine`), ...NEXT_PAIR],
    ],
  ])('%s', async (_what, between, rows) => {
    const s = await start(old);
    await s.twice(() => s.hooks().transfer.mutateAsync(convert), between);
    expect(await s.rows()).toEqual(rows);
  });
});

describe('Mark paid, sent again', () => {
  const source = bill('p', '2026-12-05');
  const plan = planResolution([source], {
    action: 'pay',
    paidOn: day('2026-12-06'),
    amount: null,
    fromNowOn: false,
    nextIds: [eid('q')],
    nextGroup: null,
    now: LATER,
  });
  const press = { plans: [plan], fields: RESOLUTION_FIELDS };

  it('pays once and makes one next occurrence', async () => {
    const s = await start(source);
    await s.twice(() => s.hooks().resolve.mutateAsync(press));
    expect(await s.rows()).toEqual(['p 1200', 'q 1200']);
    expect((await getEntry(s.db, source.id))?.status).toBe('posted');
  });

  it('taken back in between, it does not pay again', async () => {
    const s = await start(source);
    const takeBack: Statement[] = [];
    const paying = async () => {
      await s
        .hooks()
        .resolve.mutateAsync(press)
        .finally(async () => {
          const written = (await getEntry(s.db, eid('q')))?.updatedAt;
          if (written === undefined) throw new Error('not written');
          const undo = undoOf(stampPlan(plan, written), written);
          takeBack.push(...undoResolutionStatements(undo, utcMillis(written + 1)));
          await s.db.transaction(takeBack);
        });
    };
    await s.twice(paying);
    expect(takeBack).toHaveLength(3);
    expect(await s.rows()).toEqual(['p 1200']);
    expect((await getEntry(s.db, source.id))?.status).toBe('scheduled');
  });
});
