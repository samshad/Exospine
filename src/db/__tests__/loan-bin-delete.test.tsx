import type { EntryId } from '@/domain';
import { act, renderHook } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';

import { wrapperFor } from '@/db/testing';

import { useDeleteLoan, useUndoDeleteLoan } from '../hooks/use-loan-delete';
import { createEntryStatement, getEntry } from '../repositories/entries-repository';
import { getLoan } from '../repositories/loans-repository';
import { listAllBinItems } from '../repositories/recently-deleted-repository';
import type { Database } from '../startup/start-database';
import { openBinDatabase, writeBin } from '../testing/bin-fixture';
import { testEntry } from '../testing/entry-fixture';
import { loanStatement, testLoan } from '../testing/loan-fixture';

const loan = testLoan();
const LOAN = loan.id;
const row = (id: string, over = {}) =>
  testEntry({ id: id as EntryId, loanId: LOAN, accountId: null, ...over });
const principal = row('p', { kind: 'loan-principal' });
const waiting = row('w', { kind: 'loan-payment', status: 'scheduled' });

const open = async (...extra: ReturnType<typeof row>[]) => {
  const database = await openBinDatabase();
  await writeBin(database, [
    loanStatement(loan),
    ...[principal, waiting, ...extra].map(createEntryStatement),
  ]);
  return database;
};
const present = async (database: Database, id: string) =>
  (await getEntry(database.client, id as EntryId)) !== null;

describe('Delete a Loan and Undo (story 94)', () => {
  it('deletes a Loan with only its Principal row and Installments, and Undo brings every row back', async () => {
    const database = await open();
    const { result } = renderHook(() => ({ del: useDeleteLoan(), undo: useUndoDeleteLoan() }), {
      wrapper: wrapperFor(database),
    });

    const deleted = await act(() => result.current.del.mutateAsync({ loanId: LOAN }));

    expect(deleted).toMatchObject({ kind: 'deleted' });
    expect(await getLoan(database.client, LOAN)).toBeNull();
    expect(await present(database, 'p')).toBe(false);
    expect(await present(database, 'w')).toBe(false);
    expect(await listAllBinItems(database.client)).toHaveLength(1);

    if (deleted.kind !== 'deleted') throw new Error('not deleted');
    await act(() => result.current.undo.mutateAsync({ itemId: deleted.itemId }));

    expect(await getLoan(database.client, LOAN)).not.toBeNull();
    expect(await present(database, 'p')).toBe(true);
    expect(await present(database, 'w')).toBe(true);
    expect(await listAllBinItems(database.client)).toEqual([]);
  });

  it('refuses a Loan with a payment, with the use to show, and writes nothing', async () => {
    const database = await open(row('pay', { kind: 'loan-payment' }));
    const { result } = renderHook(() => useDeleteLoan(), { wrapper: wrapperFor(database) });

    const res = await act(() => result.current.mutateAsync({ loanId: LOAN }));

    expect(res).toEqual({
      kind: 'refused',
      usage: { entries: 1, budgets: 0, loans: 0, deletedItems: 0 },
    });
    expect(await getLoan(database.client, LOAN)).not.toBeNull();
    expect(await listAllBinItems(database.client)).toEqual([]);
  });

  it('says gone when the Loan is already gone', async () => {
    const database = await openBinDatabase();
    const { result } = renderHook(() => useDeleteLoan(), { wrapper: wrapperFor(database) });

    expect(await act(() => result.current.mutateAsync({ loanId: LOAN }))).toEqual({
      kind: 'gone',
    });
  });

  it('refuses with the new use when a payment is saved after the read, before the write', async () => {
    const database = await open();
    const write = database.tracker.write.bind(database.tracker);
    vi.spyOn(database.tracker, 'write').mockImplementationOnce(async (key, statements) => {
      await write('entry:late', [createEntryStatement(row('late', { kind: 'loan-payment' }))]);
      return write(key, statements);
    });
    const { result } = renderHook(() => useDeleteLoan(), { wrapper: wrapperFor(database) });

    const res = await act(() => result.current.mutateAsync({ loanId: LOAN }));

    expect(res).toMatchObject({ kind: 'refused', usage: { entries: 1 } });
    expect(await getLoan(database.client, LOAN)).not.toBeNull();
    expect(await listAllBinItems(database.client)).toEqual([]);
  });
});
