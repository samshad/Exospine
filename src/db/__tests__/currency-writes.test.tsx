import { utcMillis } from '@/domain';
import { act, renderHook, waitFor } from '@testing-library/react';
import type { ReactNode } from 'react';
import { describe, expect, it, vi } from 'vitest';

import { DatabaseProvider } from '../hooks/DatabaseProvider';
import { useCustomCurrencies } from '../hooks/use-custom-currencies';
import { useDeleteCustomCurrency } from '../hooks/use-custom-currency-delete';
import { saveCurrency } from '../testing/currency-fixture';
import { failReads } from '../testing/fail-reads';
import { wrapperFor } from '../testing/query-wrapper';
import { COIN, IN_USE, open, UNCHANGED } from './currency-writes-setup';
import { setUp } from './installment-race-setup';

describe('storage refuses a write, then recovers', () => {
  it('a delete removes the row and leaves its marker together, once', async () => {
    const app = await open();
    await app.keep(app.remove);
    expect(await app.stored()).toEqual(UNCHANGED);
    expect(await app.markers()).toEqual([]);
    await app.storageBack();
    await app.storageBack();
    expect(await app.stored()).toEqual([]);
    expect(await app.markers()).toHaveLength(1);
    expect(app.unsaved()).toBe(0);
  });

  it('a delete of a currency an Account took up meanwhile removes nothing', async () => {
    const app = await open();
    await app.keep(app.remove);
    await app.useIt();
    await app.storageBack();
    expect(await app.stored()).toEqual(UNCHANGED);
    expect(await app.markers()).toEqual([]);
    // The press said "Not saved yet". Now the delete has ended and the row, still in the list, is
    // the only sign, as for a Goal (`deleteAgainWhenHeld`).
    expect(app.unsaved()).toBe(0);
    expect(await app.lostAtNextStart()).toBe(0);
  });

  it('an edit is saved', async () => {
    const app = await open();
    await app.keep(app.edit);
    await app.storageBack();
    expect(await app.stored()).toEqual([{ code: 'ABC', name: 'Shell', exponent: 2 }]);
  });

  it('an edit of a currency an Account took up meanwhile keeps code and decimals', async () => {
    const app = await open();
    await app.keep(app.edit);
    await app.useIt();
    await app.storageBack();
    expect(await app.stored()).toEqual([{ code: 'XYZ', name: 'Shell', exponent: 0 }]);
  });
});

/** The next write is done, and its answer is lost: the Save Tracker sends it again. */
function loseAnswer(db: Awaited<ReturnType<typeof open>>['db']) {
  const real = db.transaction.bind(db);
  return vi.spyOn(db, 'transaction').mockImplementationOnce(async (statements) => {
    await real(statements);
    throw new Error('answer lost');
  });
}

describe('the answer is lost and the statements run again', () => {
  it('a delete leaves its one marker as it was', async () => {
    const app = await open();
    const write = loseAnswer(app.db);
    await act(async () => {
      await expect(app.remove()).rejects.toThrow('Not saved yet');
    });
    const first = await app.markers();
    expect(first).toHaveLength(1);
    await app.storageBack();
    expect(write).toHaveBeenCalledTimes(2);
    expect(await app.markers()).toEqual(first);
    expect(app.unsaved()).toBe(0);
  });

  it('an edit changes the same row', async () => {
    const app = await open();
    const write = loseAnswer(app.db);
    await act(async () => {
      await expect(app.edit()).rejects.toThrow('Not saved yet');
    });
    await app.storageBack();
    expect(write).toHaveBeenCalledTimes(2);
    expect(await app.stored()).toEqual([{ code: 'ABC', name: 'Shell', exponent: 2 }]);
    expect(app.unsaved()).toBe(0);
  });
});

describe('a delete and what comes before or after it', () => {
  it('a waiting edit followed by a delete does not bring the row back', async () => {
    const app = await open();
    await app.keep(app.edit);
    await app.keep(app.remove);
    await app.storageBack();
    expect(await app.stored()).toEqual([]);
    expect(await app.markers()).toHaveLength(1);
  });

  it('pressed again once it is done does nothing', async () => {
    const app = await open();
    await act(() => app.remove());
    const first = await app.markers();
    const write = vi.spyOn(app.database.tracker, 'write');
    await act(() => app.remove());
    expect(write).not.toHaveBeenCalled();
    expect(await app.markers()).toEqual(first);
  });

  it('is refused while the currency is in use, and says so', async () => {
    const app = await open();
    await app.useIt();
    await act(async () => {
      await expect(app.remove()).rejects.toThrow(IN_USE);
    });
    expect(await app.stored()).toEqual(UNCHANGED);
    expect(await app.markers()).toEqual([]);
  });

  it('says it is in use when the use starts between the plan and the write', async () => {
    const app = await open();
    const real = app.db.transaction.bind(app.db);
    vi.spyOn(app.db, 'transaction').mockImplementationOnce(async (statements) => {
      await app.useIt();
      return real(statements);
    });
    await act(async () => {
      await expect(app.remove()).rejects.toThrow(IN_USE);
    });
    expect(await app.stored()).toEqual(UNCHANGED);
    expect(await app.markers()).toEqual([]);
  });

  it('whose check after the save fails gives the error of the read; the row is gone', async () => {
    const app = await open();
    // The plan reads the list once and counts; the check reads the list again.
    failReads(app.database.client, 'FROM custom_currencies ORDER BY', 1, 1);
    await act(async () => {
      await expect(app.remove()).rejects.toThrow('read failed');
    });
    expect(await app.stored()).toEqual([]);
  });
});

it('Save pressed twice on a new currency while storage refuses gives one row', async () => {
  const app = await open(true);
  const press = () => app.hooks().save.mutateAsync({ ...COIN, id: undefined });
  await app.keep(press);
  await app.keep(press);
  await app.storageBack();
  expect(await app.stored()).toEqual(UNCHANGED);
});

describe('"Use here" in another tab while storage still refuses', () => {
  it('stores no delete, and the next start says so', async () => {
    const app = await open();
    await app.keep(app.remove);
    await act(() => app.handOver());
    app.disk.failing = false;
    expect(await app.stored()).toEqual(UNCHANGED);
    expect(await app.markers()).toEqual([]);
    expect(await app.lostAtNextStart()).toBe(1);
  });

  it('stores no edit', async () => {
    const app = await open();
    await app.keep(app.edit);
    await act(() => app.handOver());
    expect(await app.stored()).toEqual(UNCHANGED);
  });
});

it('the list is read again after a delete that was saved late', async () => {
  const app = await setUp();
  await saveCurrency(app.db, 'XYZ', 0, utcMillis(100));
  const Providers = wrapperFor(app.database);
  // The app's own provider inside: it is what reads the lists again.
  const wrapper = ({ children }: { children: ReactNode }) => (
    <Providers>
      <DatabaseProvider database={app.database}>{children}</DatabaseProvider>
    </Providers>
  );
  const { result } = renderHook(
    () => ({ list: useCustomCurrencies(), remove: useDeleteCustomCurrency() }),
    { wrapper },
  );
  await waitFor(() => {
    expect(result.current.list.data).toHaveLength(1);
  });
  app.disk.failing = true;
  await act(async () => {
    await expect(result.current.remove.mutateAsync('cc-1')).rejects.toThrow('Not saved yet');
  });
  app.disk.failing = false;
  await act(() => app.database.tracker.flush());
  await waitFor(() => {
    expect(result.current.list.data).toEqual([]);
  });
});
