import { act, renderHook } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';

import { useRowRun } from '../use-row-run';

function deferred<T>() {
  let resolve: (value: T) => void = () => undefined;
  let reject: (error: Error) => void = () => undefined;
  const promise = new Promise<T>((res, rej) => {
    resolve = res;
    reject = rej;
  });
  return { promise, resolve, reject };
}

describe('useRowRun (story 33)', () => {
  it('holds busy while the write runs, then calls done with its result', async () => {
    const { result } = renderHook(() => useRowRun());
    const write = deferred<number>();
    const done = vi.fn();
    act(() => {
      result.current.run(() => write.promise, done);
    });
    expect(result.current.busy).toBe(true);
    await act(async () => {
      write.resolve(7);
      await write.promise;
    });
    expect(done).toHaveBeenCalledWith(7);
    expect(result.current.busy).toBe(false);
  });

  it('calls failed with the error and releases busy', async () => {
    const { result } = renderHook(() => useRowRun());
    const write = deferred<number>();
    const done = vi.fn();
    const failed = vi.fn();
    const error = new Error('no');
    act(() => {
      result.current.run(() => write.promise, done, failed);
    });
    await act(async () => {
      write.reject(error);
      await write.promise.catch(() => undefined);
    });
    expect(failed).toHaveBeenCalledWith(error);
    expect(done).not.toHaveBeenCalled();
    expect(result.current.busy).toBe(false);
  });

  it('stays quiet when a failed write has no failed callback', async () => {
    const { result } = renderHook(() => useRowRun());
    await act(async () => {
      result.current.run(() => Promise.reject(new Error('no')), vi.fn());
      await Promise.resolve();
    });
    expect(result.current.busy).toBe(false);
  });
});
