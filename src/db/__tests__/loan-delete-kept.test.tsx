/** A Loan delete that the Save Tracker kept, and rows that are hard to match (#700). */
import { type EntryId, type MinorUnits, utcMillis } from '@/domain';
import { act, renderHook } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';

import type { Statement } from '../client/db-client';
import { useDeleteLoan, useUndoDeleteLoan } from '../hooks/use-loan-delete';
import { useRestoreItem } from '../hooks/use-restore-writes';
import { createEntryStatement } from '../repositories/entries-repository';
import {
  deleteLoanStatements,
  listUnusedLoanEntries,
} from '../repositories/loan-delete-repository';
import { getLoan } from '../repositories/loans-repository';
import { listAllBinItems } from '../repositories/recently-deleted-repository';
import { restoreStatements } from '../repositories/recently-deleted-restore';
import { getUndoItem } from '../repositories/recently-deleted-restore';
import { testEntry } from '../testing/entry-fixture';
import { wrapperFor } from '../testing/query-wrapper';
import { setUp } from './installment-race-setup';
import { LOAN } from './loan-action-setup';

const row = (id: string, over = {}) =>
  testEntry({
    id: id as EntryId,
    loanId: LOAN,
    accountId: null,
    categoryId: null,
    kind: 'loan-payment',
    status: 'scheduled',
    amount: 5000 as MinorUnits,
    ...over,
  });

async function open() {
  const app = await setUp();
  const { db, disk, database } = app;
  const { result } = renderHook(
    () => ({ del: useDeleteLoan(), undo: useUndoDeleteLoan(), putBack: useRestoreItem() }),
    { wrapper: wrapperFor(database) },
  );
  const stored = () => db.query('SELECT * FROM entries ORDER BY id');
  const loans = async () => (await db.query<{ name: string }>('SELECT name FROM loans')).length;
  const press = () => result.current.del.mutateAsync({ loanId: LOAN });
  /** Delete pressed while storage refuses: the Save Tracker keeps it. */
  const keep = async () => {
    disk.failing = true;
    await act(async () => {
      await expect(press()).rejects.toThrow('Not saved yet');
    });
    disk.failing = false;
  };
  const storageBack = () =>
    act(async () => {
      await database.tracker.flush();
      await new Promise((go) => setTimeout(go, 30));
    });
  const unsaved = () => database.tracker.getState().unsavedCount;
  return { ...app, hooks: () => result.current, stored, loans, press, keep, storageBack, unsaved };
}

const deleteElsewhere = async (db: Awaited<ReturnType<typeof open>>['db']) => {
  const found = await getLoan(db, LOAN);
  if (found === null) throw new Error('fixture');
  const rows = await listUnusedLoanEntries(db, LOAN);
  await db.transaction(deleteLoanStatements(found.loan, rows, utcMillis(9000), 'elsewhere'));
};

describe('a Loan delete kept while storage refuses (#700)', () => {
  it('leaves everything when a payment was recorded in another tab', async () => {
    const { db, keep, storageBack, stored, loans, unsaved, lostAtNextStart } = await open();
    await keep();
    await db.transaction([createEntryStatement(row('paid', { status: 'posted' }))]);
    const before = await stored();
    await storageBack();
    expect(await stored()).toEqual(before);
    expect(await loans()).toBe(1);
    expect(await listAllBinItems(db)).toEqual([]);
    expect(unsaved()).toBe(0);
    expect(await lostAtNextStart()).toBe(0);
  });

  it('writes no second item when the Loan was deleted in another tab', async () => {
    const { db, keep, storageBack, stored, unsaved } = await open();
    await keep();
    await deleteElsewhere(db);
    await storageBack();
    expect(await stored()).toEqual([]);
    expect((await listAllBinItems(db)).map((item) => item.groupId)).toEqual(['elsewhere']);
    expect(unsaved()).toBe(0);
  });

  it('stays when its own delete was stored without an answer and the Loan put back since', async () => {
    const { db, hooks, press, storageBack, stored, loans } = await open();
    const before = await stored();
    const works = db.transaction.bind(db);
    db.transaction = async (statements) => {
      await works(statements);
      throw new Error('no answer');
    };
    await act(async () => {
      await expect(press()).rejects.toThrow('Not saved yet');
    });
    db.transaction = works;
    const [item] = await listAllBinItems(db);
    await act(async () => {
      await hooks().putBack.mutateAsync({ itemId: item?.id ?? '' });
    });
    await storageBack();
    expect(await loans()).toBe(1);
    expect(await stored()).toHaveLength(before.length);
    expect(await listAllBinItems(db)).toEqual([]);
  });

  it('goes whole, as one item, when another tab deleted the Loan and put it back since', async () => {
    const { db, hooks, keep, storageBack, stored, loans, unsaved } = await open();
    const count = (await stored()).length;
    await keep();
    await deleteElsewhere(db);
    await db.transaction(
      restoreStatements(await getUndoItem(db, `elsewhere:${LOAN}`), utcMillis(9500)),
    );
    expect(await stored()).toHaveLength(count);
    await storageBack();
    expect(await stored()).toEqual([]);
    expect(unsaved()).toBe(0);
    const items = await listAllBinItems(db);
    expect(items).toHaveLength(1);
    await act(async () => {
      await hooks().putBack.mutateAsync({ itemId: items[0]?.id ?? '' });
    });
    expect(await stored()).toHaveLength(count);
    expect(await loans()).toBe(1);
  });

  it('gives the Undo the item of the second plan when the first was held back', async () => {
    const { db, database, hooks, press, stored } = await open();
    const write = database.tracker.write.bind(database.tracker);
    vi.spyOn(database.tracker, 'write').mockImplementationOnce(async (...sent) => {
      await db.transaction([createEntryStatement(row('late'))]);
      return write(...sent);
    });
    const count = (await stored()).length;
    const deleted = await act(press);
    if (deleted.kind !== 'deleted') throw new Error('not deleted');
    expect(await stored()).toEqual([]);
    expect((await listAllBinItems(db)).map((item) => item.id)).toEqual([deleted.itemId]);
    await act(() => hooks().undo.mutateAsync({ itemId: deleted.itemId }));
    expect(await stored()).toHaveLength(count + 1);
  });

  it('writes nothing once this device was cleared', async () => {
    const { db, database, keep, storageBack, stored } = await open();
    const before = await stored();
    await keep();
    act(() => {
      database.tracker.reset();
    });
    await storageBack();
    expect(await stored()).toEqual(before);
    expect(await listAllBinItems(db)).toEqual([]);
  });

  it('takes the new name of a Loan whose edit was saved before it', async () => {
    const { db, keep, storageBack } = await open();
    await keep();
    await db.transaction([
      { sql: "UPDATE loans SET name = 'New name', updated_at = updated_at + 1" },
    ]);
    await storageBack();
    const names = (await listAllBinItems(db)).map((item) =>
      item.payload.type === 'loan' ? item.payload.loan.name : null,
    );
    expect(names).toEqual(['New name']);
  });
});

describe('a Loan with a row that cannot be read (#700)', () => {
  const BAD: Statement = {
    sql: "UPDATE entries SET occurred_on = 'x' WHERE id = (SELECT MAX(id) FROM entries)",
  };

  it('stays whole, and the press says so after two tries', async () => {
    const { db, database, press, stored, loans, unsaved } = await open();
    await db.transaction([BAD]);
    const before = await stored();
    const write = vi.spyOn(database.tracker, 'write');
    await act(async () => {
      await expect(press()).rejects.toThrow('Not deleted');
    });
    expect(write).toHaveBeenCalledTimes(2);
    expect(await stored()).toEqual(before);
    expect(await loans()).toBe(1);
    expect(await listAllBinItems(db)).toEqual([]);
    expect(unsaved()).toBe(0);
  });

  it('ends a kept delete after two more tries, and holds up no other save', async () => {
    const { db, database, keep, storageBack, stored, unsaved, lostAtNextStart } = await open();
    await db.transaction([BAD]);
    const before = await stored();
    const write = vi.spyOn(database.tracker, 'write');
    await keep();
    await storageBack();
    expect(write).toHaveBeenCalledTimes(3);
    expect(unsaved()).toBe(0);
    expect(await stored()).toEqual(before);
    const other = await database.tracker.write('entry:other', [
      createEntryStatement(row('other', { loanId: null, kind: 'expense', status: 'posted' })),
    ]);
    expect(other).toEqual({ saved: true });
    expect(write).toHaveBeenCalledTimes(4);
    expect(await lostAtNextStart()).toBe(0);
  });
});

it.each([
  ['only its Principal row', "DELETE FROM entries WHERE kind <> 'loan-principal'", []],
  ['600 rows, all of one millisecond', 'DELETE FROM entries WHERE 0', manyRows()],
  ['ids that read as numbers or names', 'DELETE FROM entries WHERE 0', ['7', '-1', '__proto__']],
])('a Loan with %s goes whole, and Undo brings the same rows back', async (_name, sql, ids) => {
  const { db, press, hooks, stored, loans } = await open();
  await db.transaction([{ sql }, ...ids.map((id) => createEntryStatement(row(id)))]);
  const facts = async () => (await stored()).map(({ id, amount, status }) => [id, amount, status]);
  const before = await facts();
  const deleted = await act(press);
  expect(await stored()).toEqual([]);
  expect(await loans()).toBe(0);
  if (deleted.kind !== 'deleted') throw new Error('not deleted');
  await act(() => hooks().undo.mutateAsync({ itemId: deleted.itemId }));
  expect(await facts()).toEqual(before);
  expect(await loans()).toBe(1);
});

function manyRows(): string[] {
  return Array.from({ length: 600 }, (_, n) => `row-${String(n)}`);
}
