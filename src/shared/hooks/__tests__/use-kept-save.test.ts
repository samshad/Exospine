import { RetryingSaveError } from '@/shared/lib/retrying-save';
import { guardEveryPress } from '@/shared/lib/second-press';
import { act, renderHook } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import { useKeptSave } from '../use-kept-save';

vi.mock('@/shared/lib/second-press', () => ({ guardEveryPress: vi.fn() }));

beforeEach(() => {
  vi.mocked(guardEveryPress).mockClear();
});

/** The hook holding one kept write; `settle` says how the Save Tracker ended it. */
function setupKept() {
  const onSaved = vi.fn();
  let settle: (saved: boolean) => void = () => undefined;
  const error = new RetryingSaveError(
    new Promise((done) => {
      settle = done;
    }),
  );
  const { result, unmount } = renderHook(() => useKeptSave());
  let taken = false;
  act(() => {
    taken = result.current.keep(error, onSaved);
  });
  const end = (saved: boolean) =>
    act(async () => {
      settle(saved);
      await error.settled;
    });
  return { result, unmount, onSaved, taken, end };
}

describe('useKeptSave', () => {
  it('is locked while the write is kept', () => {
    const { result, onSaved, taken } = setupKept();
    expect(taken).toBe(true);
    expect(result.current.kept).toBe(true);
    expect(onSaved).not.toHaveBeenCalled();
    expect(guardEveryPress).not.toHaveBeenCalled();
  });

  it('is free again when the write lands, closes once and guards the next press', async () => {
    const { result, onSaved, end } = setupKept();
    await end(true);
    expect(result.current.kept).toBe(false);
    expect(onSaved).toHaveBeenCalledTimes(1);
    expect(guardEveryPress).toHaveBeenCalledTimes(1);
  });

  it('is free again when the write is refused, and closes nothing', async () => {
    const { result, onSaved, end } = setupKept();
    await end(false);
    expect(result.current.kept).toBe(false);
    expect(onSaved).not.toHaveBeenCalled();
    expect(guardEveryPress).not.toHaveBeenCalled();
  });

  it('closes nothing when the write lands after the screen was closed', async () => {
    const { unmount, onSaved, end } = setupKept();
    unmount();
    await end(true);
    expect(onSaved).not.toHaveBeenCalled();
    expect(guardEveryPress).not.toHaveBeenCalled();
  });

  it('does not lock for an error the Save Tracker did not keep', () => {
    const { result } = renderHook(() => useKeptSave());
    let taken = true;
    act(() => {
      taken = result.current.keep(new Error('disk full'));
    });
    expect(taken).toBe(false);
    expect(result.current.kept).toBe(false);
  });
});
