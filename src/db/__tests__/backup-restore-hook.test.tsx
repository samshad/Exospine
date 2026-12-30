import { QueryClient } from '@tanstack/react-query';
import { act, renderHook, waitFor } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';

import { seedSaved } from '@/test/seed-saved';
import { getBackupReminderFacts } from '../repositories/backup-reminder-query';
import { useBackupRestore } from '../hooks/use-backup-restore';
import { useMainCurrency } from '../hooks/use-main-currency';
import { saveKeys } from '../save/save-keys';
import { type Database, startDatabase } from '../startup/start-database';
import { fixedOwnership } from '../testing/fake-tabs';
import { createMemoryClient } from '../testing/memory-client';
import { createMemoryStorage } from '../testing/memory-storage';
import { wrapperFor } from '../testing/query-wrapper';
import { openFakeDrive } from '../testing/fake-drive';
import { createFakeLoginPort } from '../testing/fake-login-port';

async function openReadyDatabase(): Promise<Database> {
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

describe('useBackupRestore', () => {
  it('exports snapshot, restores backup, resets queryClient, and invokes onResetBookScope', async () => {
    const db = await openReadyDatabase();
    await seedSaved(
      db.tracker.write(saveKeys.backupRestore, [
        {
          sql: "INSERT INTO synced_settings (key, value, updated_at) VALUES ('mainCurrency', 'JPY', 100)",
        },
      ]),
    );

    const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    const resetSpy = vi.spyOn(queryClient, 'resetQueries');
    const onResetBookScope = vi.fn();

    const wrapper = wrapperFor(db, queryClient);

    const { result } = renderHook(
      () => ({
        backup: useBackupRestore({ onResetBookScope }),
        mainCurrency: useMainCurrency(),
      }),
      { wrapper },
    );

    await waitFor(() => {
      expect(result.current.mainCurrency.data).toBe('JPY');
    });

    const exported = await act(() => result.current.backup.exportBackup());
    expect(exported.filename).toMatch(/^exospine-backup-\d{4}-\d{2}-\d{2}\.json$/);

    // Mutate DB to USD, then restore JPY snapshot
    await seedSaved(
      db.tracker.write(saveKeys.backupRestore, [
        {
          sql: "UPDATE synced_settings SET value = 'USD', updated_at = 200 WHERE key = 'mainCurrency'",
        },
      ]),
    );

    await act(() =>
      result.current.backup.restoreBackup.mutateAsync({
        rawText: exported.json,
        safetyBackup: false,
      }),
    );

    expect(resetSpy).toHaveBeenCalledTimes(1);
    expect(onResetBookScope).toHaveBeenCalledTimes(1);
    await waitFor(() => {
      expect(result.current.mainCurrency.data).toBe('JPY');
    });
  });

  it("downloadBackup records lastBackupAt from the envelope's exportedAt", async () => {
    const db = await openReadyDatabase();
    const wrapper = wrapperFor(db);
    const click = vi
      .spyOn(HTMLAnchorElement.prototype, 'click')
      .mockImplementation(() => undefined);
    URL.createObjectURL = vi.fn(() => 'blob:x');
    URL.revokeObjectURL = vi.fn();
    const { result } = renderHook(() => useBackupRestore(), { wrapper });

    await act(() => result.current.exportBackup());
    expect((await getBackupReminderFacts(db.client)).lastBackupAt).toBeNull();
    expect(click).not.toHaveBeenCalled();

    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(1_800_000_000_000);
    try {
      await act(() => result.current.downloadBackup());
    } finally {
      vi.useRealTimers();
    }
    expect(click).toHaveBeenCalledTimes(1);
    expect((await getBackupReminderFacts(db.client)).lastBackupAt).toBe(1_800_000_000_000);
    click.mockRestore();
  });

  it('downloadBackup resolves after the file downloads even if recording lastBackupAt fails', async () => {
    const db = await openReadyDatabase();
    const click = vi
      .spyOn(HTMLAnchorElement.prototype, 'click')
      .mockImplementation(() => undefined);
    URL.createObjectURL = vi.fn(() => 'blob:x');
    URL.revokeObjectURL = vi.fn();
    vi.spyOn(db.tracker, 'write').mockRejectedValue(new Error('storage failed'));
    const { result } = renderHook(() => useBackupRestore(), { wrapper: wrapperFor(db) });

    await act(() => result.current.downloadBackup());

    expect(click).toHaveBeenCalledTimes(1);
    click.mockRestore();
  });
});
