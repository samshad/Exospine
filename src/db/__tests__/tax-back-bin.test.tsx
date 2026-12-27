/** A tax payment deleted and brought back, by Undo and by Restore (#706). */
import { type AccountId, binItemId, type CurrencyCode } from '@/domain';
import { act, renderHook } from '@testing-library/react';
import { describe, expect, it } from 'vitest';

import { useDeleteEntry, useUndoGroup } from '../hooks/use-delete-writes';
import { useRestoreGroup, useRestoreItem } from '../hooks/use-restore-writes';
import { accountStatement } from '../testing/account-fixture';
import { binAccount, writeBin } from '../testing/bin-fixture';
import { wrapperFor } from '../testing/query-wrapper';
import { BANK, columns, openTax, paid, pay, payment, SPARE, stored } from './tax-back-setup';

async function deleted() {
  const { database } = await openTax();
  const entry = await pay(database);
  const before = await columns(database);
  const { result } = renderHook(
    () => ({
      remove: useDeleteEntry(),
      undo: useUndoGroup(),
      restore: useRestoreItem(),
      restoreAll: useRestoreGroup(),
    }),
    { wrapper: wrapperFor(database) },
  );
  const group = await act(() => result.current.remove.mutateAsync({ entry, categoryName: null }));
  expect(await columns(database)).toBeNull();
  const itemId = binItemId(group, entry.id);
  return { database, entry, before, result, group, itemId };
}

describe('delete of a tax payment, then back', () => {
  it('Undo brings every column back', async () => {
    const { database, before, result, group } = await deleted();
    await act(() => result.current.undo.mutateAsync(group));
    expect(await columns(database)).toEqual(before);
    expect(before).toMatchObject({ kind: 'tax-settlement', amount: 12000 });
    expect(before).toMatchObject({ tax_filing_id: 'filing-q1' });
    expect(await paid(database)).toEqual([{ currency: 'CAD', paid: 12000 }]);
  });

  it('Restore from Recently Deleted brings every column back', async () => {
    const { database, before, result, itemId } = await deleted();
    await act(() => result.current.restore.mutateAsync({ itemId }));
    expect(await columns(database)).toEqual(before);
  });

  it('Restore all brings every column back', async () => {
    const { database, before, result, group } = await deleted();
    await act(() => result.current.restoreAll.mutateAsync(group));
    expect(await columns(database)).toEqual(before);
  });
});

/** The payment's Account closes while the payment is in Recently Deleted. */
async function accountClosed() {
  const app = await deleted();
  await writeBin(app.database, [
    { sql: 'UPDATE accounts SET is_closed = 1 WHERE id = ?', params: [BANK] },
  ]);
  return app;
}

describe('Restore of a tax payment whose Account is closed', () => {
  it('onto another Account keeps kind, amount and the link', async () => {
    const { database, before, result, itemId } = await accountClosed();
    const asked = await act(() => result.current.restore.mutateAsync({ itemId }));
    expect(asked).toMatchObject({ kind: 'refused', check: { kind: 'account-closed' } });
    await act(() => result.current.restore.mutateAsync({ itemId, targetAccountId: SPARE }));
    expect(await columns(database)).toEqual({ ...before, account_id: SPARE });
    expect(await paid(database)).toEqual([{ currency: 'CAD', paid: 12000 }]);
  });

  // The rule for every Entry (`copyTargets`): only an open Account in the row's own currency.
  it('does not take an Account in another currency, and the item stays', async () => {
    const { database, result, itemId, entry } = await accountClosed();
    const euro = 'euro' as AccountId;
    await writeBin(database, [
      accountStatement({ ...binAccount(euro), currency: 'EUR' as CurrencyCode }),
    ]);
    const answer = await act(() =>
      result.current.restore.mutateAsync({ itemId, targetAccountId: euro }),
    );
    expect(answer).toMatchObject({ kind: 'refused', check: { kind: 'account-closed' } });
    if (answer.kind !== 'refused' || answer.check.kind !== 'account-closed') throw new Error();
    expect(answer.check.targets.map(({ id }) => id)).not.toContain(euro);
    expect(await stored(database, entry)).toBeNull();
  });

  it('with no open Account in its currency says so, and the item stays', async () => {
    const { database, result, itemId } = await accountClosed();
    await writeBin(database, [{ sql: 'UPDATE accounts SET is_closed = 1', params: [] }]);
    const answer = await act(() => result.current.restore.mutateAsync({ itemId }));
    expect(answer).toMatchObject({ kind: 'refused', check: { kind: 'no-open-account' } });
    expect(await stored(database, payment())).toBeNull();
  });
});
