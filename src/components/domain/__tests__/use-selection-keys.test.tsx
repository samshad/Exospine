import type { Entry, ListRow } from '@/domain';
import { act, renderHook } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';

import { useSelectionKeys } from '../selection/use-selection-keys';

const row = (id: string): ListRow => ({
  type: 'entry',
  entry: { id, kind: 'standard', transferGroup: null } as unknown as Entry,
});
const rows = ['a', 'b', 'c', 'd'].map(row);
const [a, b, c, d] = rows as [ListRow, ListRow, ListRow, ListRow];

interface Props {
  resetKey: string;
  readAllKeys: () => Promise<string[]>;
}
const base: Props = { resetKey: 'one', readAllKeys: () => Promise.resolve(['a', 'b', 'c', 'd']) };

function setup(props: Props = base) {
  return renderHook((p: Props) => useSelectionKeys(rows, p), { initialProps: props });
}

describe('useSelectionKeys', () => {
  it('toggles a row on and off', () => {
    const { result } = setup();
    act(() => {
      result.current.toggle(b, false);
    });
    expect(result.current.keys).toEqual(['b']);
    expect(result.current.active).toBe(true);
    expect(result.current.isSelected(b)).toBe(true);
    act(() => {
      result.current.toggle(b, false);
    });
    expect(result.current.keys).toEqual([]);
    expect(result.current.active).toBe(false);
  });

  it('selects the loaded rows from the last ticked row on shift', () => {
    const { result } = setup();
    act(() => {
      result.current.toggle(a, false);
    });
    act(() => {
      result.current.toggle(c, true);
    });
    expect(result.current.keys).toEqual(['a', 'b', 'c']);
    expect(result.current.isSelected(d)).toBe(false);
  });

  it('clears on Escape', () => {
    const { result } = setup();
    act(() => {
      result.current.toggle(a, false);
    });
    act(() => {
      document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' }));
    });
    expect(result.current.keys).toEqual([]);
  });

  it('drops the keys when resetKey changes, and not back on return', () => {
    const { result, rerender } = setup();
    act(() => {
      result.current.toggle(a, false);
    });
    rerender({ ...base, resetKey: 'two' });
    expect(result.current.keys).toEqual([]);
    rerender(base);
    expect(result.current.keys).toEqual([]);
  });

  it('selects what readAllKeys returns, after beforeSelectAll', async () => {
    const calls: string[] = [];
    const beforeSelectAll = vi.fn(() => calls.push('before'));
    const readAllKeys = () => {
      calls.push('read');
      return base.readAllKeys();
    };
    const { result } = renderHook(() =>
      useSelectionKeys(rows, { ...base, readAllKeys, beforeSelectAll }),
    );
    await act(async () => {
      result.current.selectAll();
      await Promise.resolve();
    });
    expect(calls).toEqual(['before', 'read']);
    expect(result.current.keys).toEqual(['a', 'b', 'c', 'd']);
  });

  it('ignores a Select all that finishes after Clear', async () => {
    let finish: (keys: string[]) => void = () => undefined;
    const readAllKeys = () =>
      new Promise<string[]>((resolve) => {
        finish = resolve;
      });
    const { result } = setup({ ...base, readAllKeys });
    act(() => {
      result.current.selectAll();
    });
    act(() => {
      result.current.clear();
    });
    await act(async () => {
      finish(['a', 'b']);
      await Promise.resolve();
    });
    expect(result.current.keys).toEqual([]);
  });
});
