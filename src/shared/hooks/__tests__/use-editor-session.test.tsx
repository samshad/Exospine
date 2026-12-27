import { act, renderHook } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import { useEditorSession } from '../use-editor-session';

const blockers = vi.hoisted(() => ({
  shouldBlock: null as null | (() => boolean),
  current: { state: 'unblocked', proceed: vi.fn(), reset: vi.fn() },
}));

vi.mock('react-router', () => ({
  useBlocker: (shouldBlock: () => boolean) => {
    blockers.shouldBlock = shouldBlock;
    return blockers.current;
  },
}));

function deferred<T>() {
  let resolve: (value: T) => void = () => undefined;
  let reject: (error: Error) => void = () => undefined;
  const promise = new Promise<T>((res, rej) => {
    resolve = res;
    reject = rej;
  });
  return { promise, resolve, reject };
}

describe('useEditorSession', () => {
  beforeEach(() => {
    blockers.shouldBlock = null;
    blockers.current = { state: 'unblocked', proceed: vi.fn(), reset: vi.fn() };
  });

  it('ignores a second run while one is in flight', async () => {
    const onClose = vi.fn();
    const { result } = renderHook(() => useEditorSession(onClose, true));
    const first = deferred<number>();
    const write = vi.fn(() => first.promise);
    const second = vi.fn(() => Promise.resolve(2));
    act(() => {
      result.current.run(write, vi.fn());
      result.current.run(second, vi.fn());
    });
    expect(write).toHaveBeenCalledTimes(1);
    expect(second).not.toHaveBeenCalled();
    expect(result.current.controls.saving).toBe(true);
    await act(async () => {
      first.resolve(1);
      await first.promise;
    });
    expect(result.current.controls.saving).toBe(false);
  });

  it('on success marks saved, closes, then calls done with the result', async () => {
    const order: string[] = [];
    const onClose = vi.fn(() => order.push('close'));
    const done = vi.fn((value: string) => order.push(`done:${value}`));
    const { result } = renderHook(() => useEditorSession(onClose, true));
    expect(blockers.shouldBlock?.()).toBe(true);
    await act(async () => {
      result.current.run(() => Promise.resolve('ok'), done);
      await Promise.resolve();
    });
    expect(order).toEqual(['close', 'done:ok']);
    expect(result.current.saved.current).toBe(true);
    expect(blockers.shouldBlock?.()).toBe(false);
  });

  it('stays open: done runs, no close, not saved', async () => {
    const onClose = vi.fn();
    const done = vi.fn();
    const { result } = renderHook(() => useEditorSession(onClose, true));
    await act(async () => {
      result.current.run(() => Promise.resolve('ok'), done, undefined, { close: 'stay-open' });
      await Promise.resolve();
    });
    expect(done).toHaveBeenCalledWith('ok');
    expect(onClose).not.toHaveBeenCalled();
    expect(result.current.saved.current).toBe(false);
    expect(result.current.controls.saving).toBe(false);
  });

  it('closes first: closed and saved before the write settles, then done or failed', async () => {
    const onClose = vi.fn();
    const done = vi.fn();
    const failed = vi.fn();
    const { result } = renderHook(() => useEditorSession(onClose, true));
    const first = deferred<string>();
    act(() => {
      result.current.run(() => first.promise, done, failed, { close: 'before' });
    });
    expect(onClose).toHaveBeenCalledTimes(1);
    expect(result.current.saved.current).toBe(true);
    expect(result.current.controls.saving).toBe(true);
    expect(done).not.toHaveBeenCalled();
    await act(async () => {
      first.resolve('ok');
      await first.promise;
    });
    expect(done).toHaveBeenCalledWith('ok');
    expect(onClose).toHaveBeenCalledTimes(1);
    const error = new Error('no');
    await act(async () => {
      result.current.run(() => Promise.reject(error), done, failed, { close: 'before' });
      await Promise.resolve();
    });
    expect(failed).toHaveBeenCalledWith(error);
    expect(result.current.controls.saving).toBe(false);
  });

  it('on failure calls failed, stays open and clears saving', async () => {
    const onClose = vi.fn();
    const failed = vi.fn();
    const done = vi.fn();
    const { result } = renderHook(() => useEditorSession(onClose, true));
    await act(async () => {
      result.current.run(() => Promise.reject(new Error('no')), done, failed);
      await Promise.resolve();
    });
    expect(failed).toHaveBeenCalledTimes(1);
    expect(done).not.toHaveBeenCalled();
    expect(onClose).not.toHaveBeenCalled();
    expect(result.current.controls.saving).toBe(false);
    expect(result.current.saved.current).toBe(false);
    expect(blockers.shouldBlock?.()).toBe(true);
  });

  it('hands the write error to failed', async () => {
    const failed = vi.fn();
    const error = new Error('no');
    const { result } = renderHook(() => useEditorSession(vi.fn(), true));
    await act(async () => {
      result.current.run(() => Promise.reject(error), vi.fn(), failed);
      await Promise.resolve();
    });
    expect(failed).toHaveBeenCalledWith(error);
  });

  it('controls.saving follows a write in flight', async () => {
    const { result } = renderHook(() => useEditorSession(vi.fn(), true));
    expect(result.current.controls.saving).toBe(false);
    const pending = deferred<number>();
    act(() => {
      result.current.run(() => pending.promise, vi.fn());
    });
    expect(result.current.controls.saving).toBe(true);
    await act(async () => {
      pending.resolve(1);
      await pending.promise;
    });
    expect(result.current.controls.saving).toBe(false);
  });

  it('controls.cancel waits for a write and closes after', async () => {
    const onClose = vi.fn();
    const { result } = renderHook(() => useEditorSession(onClose, false));
    const pending = deferred<null>();
    act(() => {
      result.current.run(() => pending.promise, vi.fn());
    });
    act(() => {
      result.current.controls.cancel();
    });
    expect(onClose).not.toHaveBeenCalled();
    await act(async () => {
      pending.reject(new Error('x'));
      await pending.promise.catch(() => undefined);
    });
    act(() => {
      result.current.controls.cancel();
    });
    expect(onClose).toHaveBeenCalledTimes(1);
  });

  it('controls.discard opens on a blocked leave and waits for a write', async () => {
    blockers.current = { state: 'blocked', proceed: vi.fn(), reset: vi.fn() };
    const { result } = renderHook(() => useEditorSession(vi.fn(), true));
    expect(result.current.controls.discard.open).toBe(true);
    const pending = deferred<null>();
    act(() => {
      result.current.run(() => pending.promise, vi.fn());
    });
    act(() => {
      result.current.controls.discard.discard();
    });
    expect(blockers.current.proceed).not.toHaveBeenCalled();
    await act(async () => {
      pending.reject(new Error('x'));
      await pending.promise.catch(() => undefined);
    });
    act(() => {
      result.current.controls.discard.discard();
    });
    expect(blockers.current.proceed).toHaveBeenCalledTimes(1);
  });

  it('left is false while the editor is open, under a double mount too, and true after it', () => {
    const { result, unmount } = renderHook(() => useEditorSession(vi.fn(), true), {
      reactStrictMode: true,
    });
    const { left } = result.current;
    expect(left.current).toBe(false);
    unmount();
    expect(left.current).toBe(true);
  });

  it('controls.discard.keepEditing resets the blocker', () => {
    blockers.current = { state: 'blocked', proceed: vi.fn(), reset: vi.fn() };
    const { result } = renderHook(() => useEditorSession(vi.fn(), true));
    act(() => {
      result.current.controls.discard.keepEditing();
    });
    expect(blockers.current.reset).toHaveBeenCalledTimes(1);
  });
});
