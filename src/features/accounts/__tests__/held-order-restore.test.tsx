import type { AccountId } from '@/domain';
import { act, renderHook } from '@testing-library/react';
import { describe, expect, it } from 'vitest';

import { useBackupRestore } from '@/db';
import { wrapperFor } from '@/db/testing';
import { openBinDatabase } from '@/db/testing/bin-fixture';

import { useHeldAccountOrder } from '../hooks/held-order';
import { primaryMoveStands, rememberPrimaryMove } from '../hooks/primary-move';

const ORDER = ['b', 'a'] as AccountId[];

/** A held order and the Primary move of a close, in an open database that can be restored. */
async function held() {
  const database = await openBinDatabase();
  const { result } = renderHook(
    () => ({ order: useHeldAccountOrder('visit'), backup: useBackupRestore() }),
    { wrapper: wrapperFor(database) },
  );
  act(() => {
    result.current.order[1](ORDER);
  });
  const moved = rememberPrimaryMove();
  const restore = (rawText: string) =>
    result.current.backup.restoreBackup.mutateAsync({ rawText, safetyBackup: false });
  return { result, moved, restore };
}

describe('a Restore and what the Accounts pages hold', () => {
  it('drops the held order and the Primary move', async () => {
    const { result, moved, restore } = await held();
    const { json } = await act(() => result.current.backup.exportBackup());
    await act(() => restore(json));
    expect(result.current.order[0]).toBeNull();
    expect(primaryMoveStands(moved)).toBe(false);
  });

  it('keeps both when the Restore is refused', async () => {
    const { result, moved, restore } = await held();
    await act(() => expect(restore('nonsense')).rejects.toThrow());
    expect(result.current.order[0]).toEqual(ORDER);
    expect(primaryMoveStands(moved)).toBe(true);
  });
});
