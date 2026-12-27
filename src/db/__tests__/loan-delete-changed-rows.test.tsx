/** A Loan delete and rows that change around it (#700). */
import type { EntryId } from '@/domain';
import { act, renderHook } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';

import { wrapperFor } from '@/db/testing';

import type { Statement } from '../client/db-client';
import { useDeleteLoan, useUndoDeleteLoan } from '../hooks/use-loan-delete';
import { createEntryStatement } from '../repositories/entries-repository';
import { listAllBinItems } from '../repositories/recently-deleted-repository';
import type { Database } from '../startup/start-database';
import { openBinDatabase, writeBin } from '../testing/bin-fixture';
import { testEntry } from '../testing/entry-fixture';
import { loanStatement, testLoan } from '../testing/loan-fixture';

const loan = testLoan();
const LOAN = loan.id;
const row = (id: string, over = {}) =>
  testEntry({ id: id as EntryId, loanId: LOAN, accountId: null, ...over });
const principal = row('p', { kind: 'loan-principal', amount: 100000 });
const waiting = row('w', { kind: 'loan-payment', status: 'scheduled', amount: 25000 });
const BOTH = [
  { id: 'p', amount: 100000 },
  { id: 'w', amount: 25000 },
];

const open = async () => {
  const database = await openBinDatabase();
  await writeBin(database, [
    loanStatement(loan),
    ...[principal, waiting].map(createEntryStatement),
  ]);
  const { result } = renderHook(() => ({ del: useDeleteLoan(), undo: useUndoDeleteLoan() }), {
    wrapper: wrapperFor(database),
  });
  return { database, result };
};

const stored = (database: Database) =>
  database.client.query('SELECT id, amount FROM entries ORDER BY id');

/** The rows of each Recently Deleted item. */
const binned = async (database: Database) =>
  (await listAllBinItems(database.client)).map((item) =>
    item.payload.type === 'loan'
      ? item.payload.entries.map(({ id, amount }) => ({ id, amount }))
      : item.payload.type,
  );

/** `change` is saved after the delete has read, right before its first write. */
const meanwhile = (database: Database, change: Statement) => {
  const write = database.tracker.write.bind(database.tracker);
  vi.spyOn(database.tracker, 'write').mockImplementationOnce(async (key, statements) => {
    await write('entry:meanwhile', [change]);
    return write(key, statements);
  });
};

describe('Delete a Loan whose rows change (#700)', () => {
  it('bins the new amount of a row changed between the read and the write', async () => {
    const { database, result } = await open();
    meanwhile(database, {
      sql: "UPDATE entries SET amount = 30000, updated_at = updated_at + 1 WHERE id = 'w'",
      params: [],
    });

    await act(() => result.current.del.mutateAsync({ loanId: LOAN }));

    expect(await stored(database)).toEqual([]);
    expect(await binned(database)).toEqual([
      [
        { id: 'p', amount: 100000 },
        { id: 'w', amount: 30000 },
      ],
    ]);
  });

  it('takes a waiting row added between the read and the write', async () => {
    const { database, result } = await open();
    meanwhile(
      database,
      createEntryStatement(row('x', { kind: 'loan-payment', status: 'scheduled', amount: 5000 })),
    );

    await act(() => result.current.del.mutateAsync({ loanId: LOAN }));

    expect(await stored(database)).toEqual([]);
    expect(await binned(database)).toEqual([[...BOTH, { id: 'x', amount: 5000 }]]);
  });

  it('refuses when a payment is recorded between the read and the write', async () => {
    const { database, result } = await open();
    meanwhile(database, createEntryStatement(row('y', { kind: 'loan-payment', amount: 5000 })));

    const res = await act(() => result.current.del.mutateAsync({ loanId: LOAN }));

    expect(res).toMatchObject({ kind: 'refused', usage: { entries: 1 } });
    expect(await stored(database)).toEqual([...BOTH, { id: 'y', amount: 5000 }]);
    expect(await binned(database)).toEqual([]);
  });

  it('deletes and undoes as before, and sent twice removes nothing restored since', async () => {
    const { database, result } = await open();
    const sent = vi.spyOn(database.tracker, 'write');

    const deleted = await act(() => result.current.del.mutateAsync({ loanId: LOAN }));
    const statements = sent.mock.calls[0]?.[1] ?? [];
    expect(await stored(database)).toEqual([]);
    expect(await binned(database)).toEqual([BOTH]);

    if (deleted.kind !== 'deleted') throw new Error('not deleted');
    await act(() => result.current.undo.mutateAsync({ itemId: deleted.itemId }));
    expect(await stored(database)).toEqual(BOTH);
    expect(await binned(database)).toEqual([]);

    expect(statements.length).toBeGreaterThan(0);
    await database.tracker.write('entry:again', statements);
    expect(await stored(database)).toEqual(BOTH);
    expect(await binned(database)).toEqual([]);
    expect(await database.client.query('SELECT id FROM loans')).toHaveLength(1);
  });
});
