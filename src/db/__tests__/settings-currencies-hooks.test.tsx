import { seedSaved } from '@/test/seed-saved';
import { EMPTY_FILTER, HOME_BOOK_ID, parseCurrencyCode, utcMillis } from '@/domain';
import { act, renderHook, waitFor } from '@testing-library/react';
import { describe, expect, it } from 'vitest';

import { useAccounts } from '../hooks/use-accounts';
import { useCategories } from '../hooks/use-categories';
import { useCustomCurrencies, useSaveCustomCurrency } from '../hooks/use-custom-currencies';
import { useDeleteCustomCurrency } from '../hooks/use-custom-currency-delete';
import { useFilteredEntries } from '../hooks/use-filtered-entries';
import {
  useFormattingSettings,
  useUpdateFormattingSettings,
} from '../hooks/use-formatting-settings';
import { useMainCurrency } from '../hooks/use-main-currency';
import { useSetMainCurrency } from '../hooks/use-set-main-currency';
import { saveKeys } from '../save/save-keys';
import { type Database, startDatabase } from '../startup/start-database';
import { fixedOwnership } from '../testing/fake-tabs';
import { createMemoryClient } from '../testing/memory-client';
import { createMemoryStorage } from '../testing/memory-storage';
import { wrapperFor } from '../testing/query-wrapper';
import { openFakeDrive } from '../testing/fake-drive';
import { createFakeLoginPort } from '../testing/fake-login-port';

async function openDatabase(): Promise<Database> {
  const result = await startDatabase({
    checkSupport: () => Promise.resolve({ ok: true, value: true }),
    ownership: fixedOwnership(),
    openClient: createMemoryClient,
    requestPersistence: () => Promise.resolve(),
    storage: createMemoryStorage(),
    login: createFakeLoginPort(),
    drive: openFakeDrive,
  });
  if (result.kind !== 'ready') throw new Error('database did not start');
  return result.database;
}

describe('settings and custom currency db hooks', () => {
  it('useFormattingSettings and useUpdateFormattingSettings round-trip', async () => {
    const database = await openDatabase();
    const { result } = renderHook(
      () => ({ settings: useFormattingSettings(), update: useUpdateFormattingSettings() }),
      { wrapper: wrapperFor(database) },
    );

    await waitFor(() => {
      expect(result.current.settings.isSuccess).toBe(true);
    });
    expect(result.current.settings.data?.symbolFirst).toBe(true);

    await act(() =>
      result.current.update.mutateAsync({
        symbolFirst: false,
        shortNumbers: 'compact',
        percentPrecision: 1,
      }),
    );

    await waitFor(() => {
      expect(result.current.settings.data?.symbolFirst).toBe(false);
    });
    expect(result.current.settings.data?.shortNumbers).toBe('compact');
    expect(result.current.settings.data?.percentPrecision).toBe(1);
  });

  it('useSetMainCurrency updates mainCurrency without onboarding side-effects', async () => {
    const database = await openDatabase();
    const { result } = renderHook(
      () => ({
        main: useMainCurrency(),
        setMain: useSetMainCurrency(),
        accounts: useAccounts(),
        categories: useCategories(),
      }),
      { wrapper: wrapperFor(database) },
    );

    await waitFor(() => {
      expect(result.current.main.isSuccess).toBe(true);
    });
    const eur = parseCurrencyCode('EUR');
    if (!eur.ok) throw new Error('bad code');

    await act(() => result.current.setMain.mutateAsync(eur.value));

    await waitFor(() => {
      expect(result.current.main.data).toBe('EUR');
    });
    expect(result.current.accounts.data).toEqual([]);
    expect(result.current.categories.data).toEqual([]);
  });

  it('useSaveCustomCurrency and useDeleteCustomCurrency enforce in-use guard', async () => {
    const database = await openDatabase();
    const { result } = renderHook(
      () => ({
        list: useCustomCurrencies(),
        save: useSaveCustomCurrency(),
        del: useDeleteCustomCurrency(),
        setMain: useSetMainCurrency(),
      }),
      { wrapper: wrapperFor(database) },
    );

    await waitFor(() => {
      expect(result.current.list.isSuccess).toBe(true);
    });

    const saved = await act(() =>
      result.current.save.mutateAsync({
        code: 'XYZ',
        name: 'Test Coin',
        symbol: 'X',
        exponent: 3,
      }),
    );

    await waitFor(() => {
      expect(result.current.list.data).toHaveLength(1);
    });
    expect(saved.code).toBe('XYZ');

    await act(() => result.current.setMain.mutateAsync(saved.code));

    await expect(act(() => result.current.del.mutateAsync(saved.id))).rejects.toThrow();
    expect(result.current.list.data).toHaveLength(1);

    const usd = parseCurrencyCode('USD');
    if (!usd.ok) throw new Error('bad code');
    await act(() => result.current.setMain.mutateAsync(usd.value));

    await act(() => result.current.del.mutateAsync(saved.id));
    await waitFor(() => {
      expect(result.current.list.data).toEqual([]);
    });
  });

  it('useFilteredEntries uses active NumberMarks and merged custom currencies in sqlContext', async () => {
    const database = await openDatabase();
    const now = utcMillis(1000);

    await seedSaved(
      database.tracker.write(saveKeys.csvImport, [
        {
          sql: `INSERT INTO accounts (id, name, currency, created_at, updated_at)
              VALUES ('acc-1', 'Vault', 'XYZ', ?, ?)`,
          params: [now, now],
        },
        {
          sql: `INSERT INTO entries (id, account_id, direction, amount, currency, occurred_on, created_at, updated_at)
              VALUES ('ent-1', 'acc-1', 'outflow', 1500, 'XYZ', '2026-01-15', ?, ?)`,
          params: [now, now],
        },
      ]),
    );

    const { result } = renderHook(
      () => ({
        saveCurrency: useSaveCustomCurrency(),
        updateFormatting: useUpdateFormattingSettings(),
        filtered: useFilteredEntries(
          { ...EMPTY_FILTER, search: '1,500' },
          { kind: 'one', bookId: HOME_BOOK_ID },
        ),
      }),
      { wrapper: wrapperFor(database) },
    );

    await act(() =>
      result.current.saveCurrency.mutateAsync({
        code: 'XYZ',
        name: 'Test Coin',
        symbol: 'X',
        exponent: 3,
      }),
    );
    await act(() =>
      result.current.updateFormatting.mutateAsync({
        customNumberFormat: true,
        thousandsSeparator: '.',
        decimalSeparator: ',',
      }),
    );

    await waitFor(() => {
      const items = result.current.filtered.data?.pages.flatMap((p) => p.entries) ?? [];
      expect(items).toHaveLength(1);
    });
  });
});
