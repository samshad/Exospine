import { act, renderHook } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { useDeviceTick, useDeviceToday } from '../use-device-today';

vi.mock('@/shared/lib/device-clock', async () =>
  (await import('@/test/mock-device-clock')).deviceClockMock(),
);

beforeEach(() => {
  vi.useFakeTimers();
  vi.setSystemTime(new Date('2026-12-31T03:59:59Z'));
});
afterEach(() => {
  vi.useRealTimers();
});

describe('useDeviceToday', () => {
  it('gives today in the device zone and rolls over a year at its midnight', () => {
    const { result } = renderHook(() => useDeviceToday());
    expect(result.current).toBe('2026-12-30');
    act(() => {
      vi.advanceTimersByTime(24 * 3600 * 1000);
    });
    expect(result.current).toBe('2026-12-31');
    act(() => {
      vi.advanceTimersByTime(24 * 3600 * 1000);
    });
    expect(result.current).toBe('2027-01-01');
  });
});

describe('useDeviceTick', () => {
  it('gives a new tick at local midnight and when the tab returns', () => {
    vi.setSystemTime(new Date('2026-12-30T22:00:00Z'));
    const { result } = renderHook(() => useDeviceTick());
    const opened = result.current.tick;
    expect(result.current.today).toBe('2026-12-30');
    act(() => {
      vi.advanceTimersByTime(60_000);
    });
    expect(result.current.tick).toBe(opened);
    // The wait is capped at an hour, so each hour is its own tick and re-arm.
    for (let hour = 0; hour < 7; hour += 1) {
      act(() => {
        vi.advanceTimersByTime(3600 * 1000);
      });
    }
    const afterMidnight = result.current.tick;
    expect(afterMidnight).not.toBe(opened);
    expect(result.current.today).toBe('2026-12-31');
    act(() => {
      vi.setSystemTime(new Date(Date.now() + 1000));
      document.dispatchEvent(new Event('visibilitychange'));
    });
    expect(result.current.tick).not.toBe(afterMidnight);
  });
});
