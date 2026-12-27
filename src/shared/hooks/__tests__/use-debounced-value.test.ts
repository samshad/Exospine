import { act, renderHook } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { useDebouncedValue } from '../use-debounced-value';

beforeEach(() => {
  vi.useFakeTimers();
});
afterEach(() => {
  vi.useRealTimers();
});

describe('useDebouncedValue', () => {
  it('follows the value once it holds still', () => {
    const { result, rerender } = renderHook(({ v }) => useDebouncedValue(v, 250), {
      initialProps: { v: 'a' },
    });
    expect(result.current[0]).toBe('a');
    rerender({ v: 'ab' });
    expect(result.current[0]).toBe('a');
    act(() => {
      vi.advanceTimersByTime(250);
    });
    expect(result.current[0]).toBe('ab');
  });

  it('takes the latest value at once on flush, as Select all does after typing', () => {
    const { result, rerender } = renderHook(({ v }) => useDebouncedValue(v, 250), {
      initialProps: { v: 'cost' },
    });
    rerender({ v: 'costco' });
    act(() => {
      result.current[1]();
    });
    expect(result.current[0]).toBe('costco');
  });
});
