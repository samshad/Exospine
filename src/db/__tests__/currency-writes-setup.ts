import { act, renderHook } from '@testing-library/react';
import { expect } from 'vitest';

import { useSaveCustomCurrency } from '../hooks/use-custom-currencies';
import { useDeleteCustomCurrency } from '../hooks/use-custom-currency-delete';
import { listCustomCurrencies } from '../repositories/custom-currency-repository';
import { markerRows } from '../testing/bin-fixture';
import { saveCurrency } from '../testing/currency-fixture';
import { wrapperFor } from '../testing/query-wrapper';
import { setUp } from './installment-race-setup';

export const COIN = { id: 'cc-1', code: 'XYZ', name: 'Coin', symbol: 'X', exponent: 0 };
export const CHANGED = { ...COIN, code: 'ABC', name: 'Shell', exponent: 2 };
export const IN_USE = 'Not deleted: it is in use.';
export const UNCHANGED = [{ code: 'XYZ', name: 'Coin', exponent: 0 }];

/** A started database that refuses writes on demand, with the currency XYZ unless `empty`. */
export async function open(empty = false) {
  const app = await setUp();
  const { db, disk, database } = app;
  if (!empty) await saveCurrency(db, 'XYZ', 0, 100);
  const { result } = renderHook(
    () => ({ save: useSaveCustomCurrency(), remove: useDeleteCustomCurrency() }),
    { wrapper: wrapperFor(database) },
  );
  const hooks = () => result.current;
  const remove = () => hooks().remove.mutateAsync('cc-1');
  const edit = () => hooks().save.mutateAsync(CHANGED);
  /** Pressed while storage refuses writes: the Save Tracker keeps it. */
  const keep = async (press: () => Promise<unknown>) => {
    disk.failing = true;
    await act(async () => {
      await expect(press()).rejects.toThrow('Not saved yet');
    });
  };
  const storageBack = () =>
    act(async () => {
      disk.failing = false;
      await database.tracker.flush();
      await new Promise((go) => setTimeout(go, 20));
    });
  const useIt = () =>
    db.transaction([
      {
        sql: `INSERT INTO accounts (id, name, currency, created_at, updated_at)
          VALUES ('a9', 'Vault', 'XYZ', 10, 10)`,
      },
    ]);
  /** The one use `useIt` made ends: the Account moves to another currency. */
  const useEnds = () =>
    db.transaction([{ sql: `UPDATE accounts SET currency = 'CAD' WHERE id = 'a9'` }]);
  const stored = async () =>
    (await listCustomCurrencies(db)).map(({ code, name, exponent }) => ({ code, name, exponent }));
  // Read from storage itself: after "Use here" this tab's own client answers nothing.
  const markers = () => markerRows({ client: db }, 'custom_currencies');
  const unsaved = () => database.tracker.getState().unsavedCount;
  return {
    ...app,
    remove,
    edit,
    keep,
    storageBack,
    useIt,
    useEnds,
    stored,
    markers,
    unsaved,
    hooks,
  };
}
