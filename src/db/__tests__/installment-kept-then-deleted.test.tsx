import type { CategoryId, EntryId } from '@/domain';
import { act, renderHook } from '@testing-library/react';
import { expect, it } from 'vitest';

import type { Statement } from '../client/db-client';
import { useDeleteEntry, useUndoGroup } from '../hooks/use-delete-writes';
import { type LatePayment, usePayLoan } from '../hooks/use-loan-actions';
import { useRestoreItem } from '../hooks/use-restore-writes';
import { getEntry } from '../repositories/entries-repository';
import { listAllBinItems } from '../repositories/recently-deleted-repository';
import { categorySeed, testCategory } from '../testing/catalog-fixtures';
import { wrapperFor } from '../testing/query-wrapper';
import { setUp, TODAY, undoable } from './installment-race-setup';
import { LOAN } from './loan-action-setup';

/**
 * A payment is saved but its answer is lost, so the Save Tracker keeps it. The person deletes it,
 * which first tries the kept write again. The answer of the payment is lost `times` times: with 2,
 * it is tried once more after the delete; with 3, also after it was put back.
 */
async function deletedWhileKept(onInstallment: boolean, times: number) {
  const { db, database, first, payments, waiting } = await setUp();
  // The counted Category of the Loan: a payment is put back only while it exists.
  await db.transaction(categorySeed([testCategory({ id: 'old' as CategoryId })]));
  const works = db.transaction.bind(db);
  let kept: readonly Statement[] | null = null;
  let lost = 0;
  db.transaction = async (statements) => {
    kept ??= statements;
    await works(statements);
    if (statements !== kept) return;
    lost += 1;
    if (lost <= times) throw new Error('answer lost');
  };
  const late: LatePayment[] = [];
  const { result } = renderHook(
    () => ({
      pay: usePayLoan((one) => late.push(one)),
      remove: useDeleteEntry(),
      undo: useUndoGroup(),
      restore: useRestoreItem(),
    }),
    { wrapper: wrapperFor(database) },
  );
  const paying = onInstallment ? first.id : null;
  const input = {
    loanId: LOAN,
    seen: null,
    amount: 25000,
    date: TODAY,
    today: TODAY,
    accountId: null,
    paying,
  };
  await act(() => expect(result.current.pay.mutateAsync(input)).rejects.toThrow('Not saved yet'));
  const [row] = await db.query<{ id: EntryId }>(
    "SELECT id FROM entries WHERE loan_id = ? AND kind = 'loan-payment' AND status = 'posted'",
    [LOAN],
  );
  const entry = row === undefined ? null : await getEntry(db, row.id);
  if (entry === null) throw new Error('the payment was not saved');
  const groupId = await act(() => result.current.remove.mutateAsync({ entry, categoryName: null }));
  const flush = () => act(() => database.tracker.flush());
  return { db, database, hooks: result.current, entry, groupId, flush, payments, waiting, late };
}

const WAYS = [
  ['on an Installment', true, 1],
  ['on an Installment', true, 2],
  ['on no Installment', false, 1],
  ['on no Installment', false, 2],
] as const;

it.each(WAYS)(
  'a payment %s that was deleted while it was kept stays deleted (%s, answer lost %i times)',
  async (_, onInstallment, times) => {
    const { database, flush, payments, waiting, late } = await deletedWhileKept(
      onInstallment,
      times,
    );
    await flush();
    expect(await payments()).toEqual([]);
    expect(await waiting()).toEqual([25000, 25000, 25000]);
    expect(database.tracker.getState().unsavedCount).toBe(0);
    // It counts as written once, which `announceLatePayment` keeps quiet about.
    expect(late.map(undoable)).toEqual([1]);
  },
);

const PUT_BACK = [
  ['on an Installment', true],
  ['on no Installment', false],
] as const;

it.each(
  PUT_BACK.flatMap(([on, onInstallment]) =>
    (['Undo', 'Recently Deleted'] as const).flatMap((way) =>
      [1, 2, 3].map((times) => [on, way, times, onInstallment] as const),
    ),
  ),
)(
  'a payment %s, deleted while it was kept, comes back whole and once by %s (answer lost %i times)',
  async (_, way, times, onInstallment) => {
    const { db, hooks, entry, groupId, flush, payments, waiting } = await deletedWhileKept(
      onInstallment,
      times,
    );
    if (way === 'Undo') {
      await act(() => hooks.undo.mutateAsync(groupId));
    } else {
      const [item] = await listAllBinItems(db);
      const back = await act(() => hooks.restore.mutateAsync({ itemId: item?.id ?? '' }));
      expect(back).toMatchObject({ kind: 'restored' });
    }
    await flush();
    expect(await payments()).toEqual([25000]);
    expect(await waiting()).toEqual([25000, 25000, 25000]);
    const back = await getEntry(db, entry.id);
    expect(back).toEqual({ ...entry, updatedAt: back?.updatedAt });
  },
);
