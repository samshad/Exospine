import { act, renderHook } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';

const { toast, announceBulk, guardSecondPress, rows } = vi.hoisted(() => ({
  guardSecondPress: vi.fn(),
  toast: Object.assign(vi.fn(), { warning: vi.fn(), error: vi.fn() }),
  announceBulk: vi.fn(),
  rows: [{ id: 'a' }, { id: 'b' }],
}));
vi.mock('sonner', () => ({ toast }));
vi.mock('@/shared/lib/second-press', () => ({ guardSecondPress }));
vi.mock('../selection/bulk-announce', () => ({ announceBulk }));

import { useBulkFlow } from '../selection/use-bulk-flow';

const some = { eligible: [{}], skipped: [] } as never;
const none = { eligible: [], skipped: [] } as never;
const tail = {
  doneText: () => 'done',
  undo: () => Promise.resolve({ left: 0 }),
  failedText: 'Nope',
};

function setup(pending = false) {
  const clear = vi.fn();
  const selection = { clear };
  const hook = renderHook(() => useBulkFlow<string>(selection, rows, pending));
  return { ...hook, clear };
}
const outcome = (entries: number) => ({ token: null, done: { entries }, skipped: [] });

describe('useBulkFlow', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('opens when something is eligible', () => {
    const { result } = setup();
    act(() => {
      result.current.open(some, 'pick');
    });
    expect(result.current.picked).toBe('pick');
  });

  it.each([
    { does: 'guards a second press after a write from a dialog', picked: 'pick', calls: 1 },
    { does: 'does not guard after a write with no dialog', picked: null, calls: 0 },
  ])('$does', async ({ picked, calls }) => {
    const { result } = setup();
    if (picked !== null) {
      act(() => {
        result.current.open(some, picked);
      });
    }
    await act(async () => {
      result.current.finish(() => Promise.resolve(outcome(1)), tail);
      await Promise.resolve();
    });
    expect(announceBulk).toHaveBeenCalledTimes(1);
    expect(guardSecondPress).toHaveBeenCalledTimes(calls);
  });

  it('does nothing with no live rows', () => {
    const selection = { clear: vi.fn() };
    const { result } = renderHook(() => useBulkFlow<string>(selection, [], false));
    act(() => {
      result.current.open(some, 'pick');
    });
    expect(result.current.picked).toBeNull();
    expect(toast.warning).not.toHaveBeenCalled();
  });

  it('shows "Nothing changed." and keeps picked null when no row is eligible', () => {
    const { result } = setup();
    act(() => {
      result.current.open(none, 'pick');
    });
    expect(result.current.picked).toBeNull();
    expect(toast.warning).toHaveBeenCalledWith('Nothing changed.');
  });

  it('closes, clears the selection and announces when the write changed something', async () => {
    const { result, clear } = setup();
    act(() => {
      result.current.open(some, 'pick');
    });
    await act(async () => {
      result.current.finish(() => Promise.resolve(outcome(2)), tail);
      await Promise.resolve();
    });
    expect(result.current.picked).toBeNull();
    expect(clear).toHaveBeenCalledOnce();
    expect(announceBulk).toHaveBeenCalledWith(outcome(2), tail.doneText, tail.undo);
  });

  it('keeps the selection when nothing changed', async () => {
    const { result, clear } = setup();
    await act(async () => {
      result.current.finish(() => Promise.resolve(outcome(0)), tail);
      await Promise.resolve();
    });
    expect(clear).not.toHaveBeenCalled();
    expect(announceBulk).toHaveBeenCalledOnce();
  });

  it('toasts the failed text when the write fails', async () => {
    const { result } = setup();
    await act(async () => {
      result.current.finish(() => Promise.reject(new Error('boom')), tail);
      await Promise.resolve();
    });
    expect(toast.error).toHaveBeenCalledWith('Nope');
    expect(announceBulk).not.toHaveBeenCalled();
  });

  it('starts no second write while the first is on its way, and one again after it', async () => {
    const { result } = setup();
    let land: () => void = () => undefined;
    const write = vi.fn(
      () =>
        new Promise<ReturnType<typeof outcome>>((done) => {
          land = () => {
            done(outcome(1));
          };
        }),
    );
    act(() => {
      result.current.finish(write, tail);
      result.current.finish(write, tail);
    });
    expect(write).toHaveBeenCalledTimes(1);
    await act(async () => {
      land();
      await new Promise((done) => setTimeout(done, 0));
    });
    expect(announceBulk).toHaveBeenCalledTimes(1);
    act(() => {
      result.current.finish(write, tail);
    });
    expect(write).toHaveBeenCalledTimes(2);
  });

  it('ignores cancel while a write is pending and closes otherwise', () => {
    const selection = { clear: vi.fn() };
    const { result, rerender } = renderHook(
      ({ pending }) => useBulkFlow<string>(selection, rows, pending),
      { initialProps: { pending: false } },
    );
    act(() => {
      result.current.open(some, 'pick');
    });
    rerender({ pending: true });
    act(() => {
      result.current.cancel();
    });
    expect(result.current.picked).toBe('pick');
    rerender({ pending: false });
    act(() => {
      result.current.cancel();
    });
    expect(result.current.picked).toBeNull();
  });

  it('does not open while a write is pending', () => {
    const { result } = setup(true);
    act(() => {
      result.current.open(some, 'pick');
    });
    expect(result.current.picked).toBeNull();
  });
});
