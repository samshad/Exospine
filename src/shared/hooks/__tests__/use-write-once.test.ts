import { RetryingSaveError } from '@/shared/lib/retrying-save';
import { renderHook } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';

import { useWriteOnce } from '../use-write-once';

const setup = () => renderHook(() => useWriteOnce());

describe('useWriteOnce', () => {
  it('starts nothing on a second press while the first write is on its way', async () => {
    const { result, rerender } = setup();
    let land: (value: string) => void = () => undefined;
    const first = result.current(
      () =>
        new Promise<string>((done) => {
          land = done;
        }),
    );
    const second = vi.fn(() => Promise.resolve('second'));
    expect(result.current(second)).toBeUndefined();
    rerender();
    expect(result.current(second)).toBeUndefined();
    expect(second).not.toHaveBeenCalled();
    land('first');
    await expect(first).resolves.toBe('first');
  });

  it.each<[string, () => Promise<unknown>]>([
    ['a success', () => Promise.resolve({ kind: 'done' })],
    ['a refusal', () => Promise.resolve({ kind: 'refused' })],
    ['an error', () => Promise.reject(new Error('disk full'))],
    ['a kept save', () => Promise.reject(new RetryingSaveError(new Promise(() => undefined)))],
  ])('is free again after %s', async (_, write) => {
    const { result } = setup();
    await result.current(write)?.catch(() => undefined);
    await expect(result.current(() => Promise.resolve('next'))).resolves.toBe('next');
  });
});
