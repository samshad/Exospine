/** A Restore all of rows that a kept Undo still writes is no press: nothing is remembered (#700, #738). */
import { testEntry } from '@/db/testing';
import { buildDeleteBundle, type EntryId, utcMillis } from '@/domain';
import { renderHook } from '@testing-library/react';
import { expect, it, vi } from 'vitest';

import { useRestoreFlow } from '../hooks/use-restore-flow';

const calls = vi.hoisted(() => ({
  isHeld: vi.fn<(items: readonly unknown[]) => boolean>(),
  remember: vi.fn<(groupId: string, items: number) => void>(),
  write: vi.fn(() => Promise.resolve({ restored: 2, kept: 0 })),
}));

vi.mock('@/db', async (original) => {
  const idle = () => ({ isPending: false, mutateAsync: calls.write });
  return {
    ...(await original<object>()),
    useAccounts: () => ({ data: [] }),
    useRestoreItem: idle,
    useRestoreGroup: idle,
    useRestoreLinkChoice: idle,
  };
});
vi.mock('@/db/tax', () => ({ useReadTaxPaidAgain: () => () => Promise.resolve() }));
vi.mock('../hooks/use-held-items', async (original) => ({
  ...(await original<object>()),
  useHeldItems: () => calls.isHeld,
}));
vi.mock('../hooks/use-late-restore', () => ({
  useLateRestore: () => ({ rememberPressedGroup: calls.remember }),
}));

const deleted = (groupId: string, ...ids: string[]) =>
  buildDeleteBundle(
    ids.map((id) => ({
      type: 'entry',
      entry: testEntry({ id: id as EntryId }),
      categoryName: null,
    })),
    utcMillis(1000),
    groupId,
  ).items;

it('remembers and writes a Restore all only when none of its rows is held', () => {
  const group = deleted('g', 'a', 'b');
  const other = deleted('other', 'c');
  const { result } = renderHook(() => useRestoreFlow([...group, ...other]));

  calls.isHeld.mockReturnValue(true);
  result.current.restoreAll('g');
  expect(calls.isHeld).toHaveBeenCalledWith(group);
  expect(calls.remember).not.toHaveBeenCalled();
  expect(calls.write).not.toHaveBeenCalled();

  calls.isHeld.mockReturnValue(false);
  result.current.restoreAll('g');
  expect(calls.remember.mock.calls).toEqual([['g', 2]]);
  expect(calls.write).toHaveBeenCalledWith('g');
});
