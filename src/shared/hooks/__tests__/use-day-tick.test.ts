import { act, renderHook } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { type DayTick, useDayTick as useDayTickWith } from '../use-day-tick';

vi.mock('@/shared/lib/device-clock', async () =>
  (await import('@/test/mock-device-clock')).deviceClockMock(),
);

// The hook does not know what "next day" means; the caller passes that rule (in the app, the domain's
// `msUntilMidnight`). Here the next day starts at a fixed instant, so these tests cover only the hook's timing.
let nextDayAt = Date.parse('2026-01-02T04:00:00Z');
const untilNextDay = ({ now }: DayTick): number => nextDayAt - now;
const useDayTick = () => useDayTickWith(untilNextDay);

// Halifax is UTC-4 in winter: 23:59:58 on 2026-01-01 there is 03:59:58Z on the 2nd.
beforeEach(() => {
  vi.useFakeTimers({ shouldAdvanceTime: false });
  vi.setSystemTime(new Date('2026-01-02T03:59:58Z'));
  nextDayAt = Date.parse('2026-01-02T04:00:00Z');
});
afterEach(() => {
  vi.useRealTimers();
});

describe('useDayTick', () => {
  it('re-renders at the next midnight in the device zone', () => {
    const { result } = renderHook(() => useDayTick());
    const first = result.current.now;
    act(() => {
      vi.advanceTimersByTime(1500);
    });
    expect(result.current.now).toBe(first);
    act(() => {
      vi.advanceTimersByTime(600);
    });
    expect(result.current.now).toBeGreaterThan(first);
    expect(new Date(result.current.now).toISOString()).toBe('2026-01-02T04:00:00.000Z');
    expect(result.current.timeZone).toBe('America/Halifax');
  });

  it('re-reads hourly on a long wait and still ticks at the next day', () => {
    // 01:00 on a Halifax spring-forward day (2026-03-08): the next midnight is 22 h away.
    vi.setSystemTime(new Date('2026-03-08T05:00:00Z'));
    nextDayAt = Date.parse('2026-03-09T03:00:00Z');
    const { result } = renderHook(() => useDayTick());
    for (let hour = 0; hour < 22; hour += 1) {
      act(() => {
        vi.advanceTimersByTime(3_600_000);
      });
    }
    act(() => {
      vi.advanceTimersByTime(1000);
    });
    expect(result.current.now).toBeGreaterThanOrEqual(Date.parse('2026-03-09T03:00:00Z'));
  });

  it('reads the clock again when the tab becomes visible', () => {
    const { result } = renderHook(() => useDayTick());
    const first = result.current.now;
    vi.setSystemTime(new Date('2026-07-03T15:00:00Z'));
    const state = vi.spyOn(document, 'visibilityState', 'get').mockReturnValue('hidden');
    act(() => {
      document.dispatchEvent(new Event('visibilitychange'));
    });
    expect(result.current.now).toBe(first);
    state.mockReturnValue('visible');
    act(() => {
      document.dispatchEvent(new Event('visibilitychange'));
    });
    expect(new Date(result.current.now).toISOString()).toBe('2026-07-03T15:00:00.000Z');
  });

  it('clears its timer and listener on unmount', () => {
    const { unmount } = renderHook(() => useDayTick());
    const removed = vi.spyOn(document, 'removeEventListener');
    unmount();
    expect(removed).toHaveBeenCalledWith('visibilitychange', expect.any(Function));
    expect(vi.getTimerCount()).toBe(0);
  });
});
