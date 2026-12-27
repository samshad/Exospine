import { buildDeleteBundle, type CategoryId, type Entry, HOME_BOOK_ID, utcMillis } from '@/domain';
import { act, renderHook, waitFor } from '@testing-library/react';
import { expect, it } from 'vitest';

import {
  FOUR,
  paid,
  planLoan,
  planOf,
  principal,
} from '../../domain/loans/__tests__/loan-fault-fixtures';
import { usePayLoan } from '../hooks/use-loan-actions';
import { useDeleteLoan } from '../hooks/use-loan-delete';
import { useLoanFault, useLoanFaults, useLostLoans } from '../hooks/use-loan-faults';
import { useRestoreItem } from '../hooks/use-restore-writes';
import { useSaveLoan } from '../hooks/use-save-loan';
import { createEntryStatement } from '../repositories/entries-repository';
import { deleteBundleStatements } from '../repositories/recently-deleted-repository';
import { openBinDatabase, writeBin } from '../testing/bin-fixture';
import { loanStatement } from '../testing/loan-fixture';
import { wrapperFor } from '../testing/query-wrapper';
import { date, TODAY } from './loan-action-setup';

const LOAN = planLoan({ countedCategoryId: 'cat-salary' as CategoryId, bookId: HOME_BOOK_ID });
const TWICE = [...planOf(1, FOUR), ...planOf(9, FOUR)];

async function open(rows: readonly Entry[]) {
  const database = await openBinDatabase();
  await writeBin(database, [
    loanStatement(LOAN),
    ...[principal(), ...rows].map((row) => createEntryStatement(row)),
  ]);
  const { result } = renderHook(
    () => ({
      all: useLoanFaults(),
      one: useLoanFault(LOAN.id),
      none: useLoanFault(null),
      lost: useLostLoans(),
      pay: usePayLoan(),
      save: useSaveLoan(),
      restore: useRestoreItem(),
      remove: useDeleteLoan(),
    }),
    { wrapper: wrapperFor(database) },
  );
  await waitFor(() => {
    expect(result.current.one.isSuccess && result.current.lost.isSuccess).toBe(true);
  });
  return { database, result };
}
type Hooks = Awaited<ReturnType<typeof open>>['result'];

const showsMade = (result: Hooks, made: number) =>
  waitFor(() => {
    expect(result.current.one.data).toMatchObject({ kind: 'doubled', made });
    expect(result.current.all.data?.[0]?.fault).toMatchObject({ kind: 'doubled', made });
  });

it('reads again after a payment is recorded', async () => {
  const { result } = await open(TWICE);
  await showsMade(result, 0);
  const pay = { loanId: LOAN.id, seen: null, amount: 5000, date: TODAY, today: TODAY };
  await act(() => result.current.pay.mutateAsync({ ...pay, accountId: null, paying: null }));
  await showsMade(result, 1);
  expect(result.current.none.fetchStatus).toBe('idle');
});

it('reads again after the Loan is edited', async () => {
  const { result } = await open(TWICE);
  await showsMade(result, 0);
  const loan = { ...LOAN, name: 'Renamed' };
  await act(() => result.current.save.mutateAsync({ loan, startOn: date('2026-02-01') }));
  await waitFor(() => {
    expect(result.current.all.data?.[0]?.loan.name).toBe('Renamed');
  });
});

it('reads again after a payment is restored from Recently Deleted', async () => {
  const entry = paid('p');
  const { database, result } = await open(TWICE);
  const bundle = buildDeleteBundle(
    [{ type: 'entry', entry, categoryName: null }],
    utcMillis(Date.now()),
    'g',
  );
  await writeBin(database, [createEntryStatement(entry)]);
  await writeBin(database, deleteBundleStatements(bundle));
  await showsMade(result, 0);
  const [item] = await database.client.query<{ id: string }>('SELECT id FROM recently_deleted');
  await act(() => result.current.restore.mutateAsync({ itemId: item?.id ?? '' }));
  await showsMade(result, 1);
});

it('finds nothing after a Loan is deleted in the ordinary way', async () => {
  const { database, result } = await open(planOf(1, FOUR));
  const gone = await act(() => result.current.remove.mutateAsync({ loanId: LOAN.id }));
  expect(gone).toMatchObject({ kind: 'deleted' });
  expect(await database.client.query('SELECT id FROM loans')).toEqual([]);
  expect((await result.current.lost.refetch()).data).toEqual([]);
  expect(result.current.all.data).toEqual([]);
});
