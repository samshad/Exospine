import { type LoanId } from '@/domain';
import { act, renderHook } from '@testing-library/react';
import { expect, it } from 'vitest';

import { useUndoGroup } from '../hooks/use-delete-writes';
import { createEntryStatement } from '../repositories/entries-repository';
import { listAllBinItems } from '../repositories/recently-deleted-repository';
import { binned, openBinDatabase, writeBin } from '../testing/bin-fixture';
import { loanRow, loanStatement, testLoan } from '../testing/loan-fixture';
import { createMemoryClient } from '../testing/memory-client';
import { wrapperFor } from '../testing/query-wrapper';

const LOAN = 'loan-1' as LoanId;

/** 1,000.00 lent, 500.00 paid; two payments of 400.00 were deleted, one after the other. */
async function twoDeleted() {
  const storage = await createMemoryClient();
  const database = await openBinDatabase(() => Promise.resolve(storage));
  await writeBin(database, [
    loanStatement(testLoan({ id: LOAN })),
    createEntryStatement(loanRow('start', LOAN, 'loan-principal', 100000)),
    createEntryStatement(loanRow('paid', LOAN, 'loan-payment', 50000, { direction: 'inflow' })),
  ]);
  await binned(database, loanRow('a', LOAN, 'loan-payment', 40000, { direction: 'inflow' }));
  await binned(database, loanRow('b', LOAN, 'loan-payment', 40000, { direction: 'inflow' }));
  const { result } = renderHook(() => useUndoGroup(), { wrapper: wrapperFor(database) });
  const payments = async () =>
    (
      await database.client.query<{ id: string }>(
        "SELECT id FROM entries WHERE kind = 'loan-payment' ORDER BY id",
      )
    ).map((row) => row.id);
  const undo = (group: string) => act(() => result.current.mutateAsync(group));
  return { database, storage, payments, undo };
}

it('refuses the second of two single Undos once the first one is saved', async () => {
  const { database, payments, undo } = await twoDeleted();
  await undo('g-a');
  await expect(undo('g-b')).rejects.toMatchObject({ refusal: 'above-limit', items: 1 });
  expect(await payments()).toEqual(['a', 'paid']);
  expect((await listAllBinItems(database.client)).map((item) => item.itemId)).toEqual(['b']);
});
