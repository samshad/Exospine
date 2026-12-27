/** A tax payment while its filing is unmarked, brought back or deleted for good (#706). */
import { act, renderHook } from '@testing-library/react';
import { describe, expect, it } from 'vitest';

import { useDeleteForever, useRestoreItem } from '../hooks/use-restore-writes';
import { listAllBinItems } from '../repositories/recently-deleted-repository';
import { wrapperFor } from '../testing/query-wrapper';
import { useUndoUnmarkTaxFiling, useUnmarkTaxFiling } from '../tax';
import { columns, FILING, filingsOf, openTax, paid, pay, payment, stored } from './tax-back-setup';

async function unmarked() {
  const { database } = await openTax();
  await pay(database);
  const before = { row: await columns(database), paid: await paid(database) };
  const { result } = renderHook(
    () => ({
      unmark: useUnmarkTaxFiling(),
      undo: useUndoUnmarkTaxFiling(),
      restore: useRestoreItem(),
      forever: useDeleteForever(),
    }),
    { wrapper: wrapperFor(database) },
  );
  const done = await act(() => result.current.unmark.mutateAsync({ taxFilingId: FILING }));
  if (done.kind !== 'deleted') throw new Error('not unmarked');
  expect(await filingsOf(database)).toEqual([]);
  expect(await columns(database)).toEqual(before.row);
  return { database, before, result, itemId: done.itemId };
}

describe('the filing of a tax payment is unmarked', () => {
  it.each(['undo', 'restore'] as const)(
    'and brought back by %s: the payment is paid for it again',
    async (way) => {
      const { database, before, result, itemId } = await unmarked();
      await act(async () => {
        await result.current[way].mutateAsync({ itemId });
      });
      expect(await filingsOf(database)).toEqual([FILING]);
      expect(await columns(database)).toEqual(before.row);
      expect(await paid(database)).toEqual(before.paid);
      expect(before.paid).toEqual([{ currency: 'CAD', paid: 12000 }]);
    },
  );

  it('and deleted for good: the payment stays and can be read', async () => {
    const { database, before, result, itemId } = await unmarked();
    await act(() => result.current.forever.mutateAsync(itemId));
    expect(await listAllBinItems(database.client)).toEqual([]);
    expect(await columns(database)).toEqual(before.row);
    expect(await stored(database)).toEqual(payment({ updatedAt: payment().updatedAt }));
  });
});
