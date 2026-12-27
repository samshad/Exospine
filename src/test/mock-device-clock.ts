import { vi } from 'vitest';

import type * as DeviceClock from '@/shared/lib/device-clock';

/**
 * Fake device clock for tests. Register it once per test file:
 *
 *   vi.mock('@/shared/lib/device-clock', async () =>
 *     (await import('@/test/mock-device-clock')).deviceClockMock());
 *
 * By default the time follows `Date.now()` (so `vi.useFakeTimers` and
 * `vi.setSystemTime` drive it) and the zone is America/Halifax. Call
 * `setDeviceClock` to pin either one; the shared test setup resets it after
 * every test.
 */
const DEFAULT_ZONE = 'America/Halifax';

let pinnedNow: number | null = null;
let zone = DEFAULT_ZONE;

export function setDeviceClock(over: { now?: number; zone?: string }): void {
  if (over.now !== undefined) pinnedNow = over.now;
  if (over.zone !== undefined) zone = over.zone;
}

export function resetDeviceClock(): void {
  pinnedNow = null;
  zone = DEFAULT_ZONE;
}

const now = (): number => pinnedNow ?? Date.now();

function minutesIn(timeZone: string, at: number): number {
  const parts = new Intl.DateTimeFormat('en-US', {
    timeZone,
    hour: 'numeric',
    minute: 'numeric',
    hourCycle: 'h23',
  }).formatToParts(new Date(at));
  const pick = (type: string): number => Number(parts.find((p) => p.type === type)?.value);
  return pick('hour') * 60 + pick('minute');
}

/** The module replacement for `vi.mock`: every device-clock export reads this fake, never the real clock or zone. */
export async function deviceClockMock(): Promise<typeof DeviceClock> {
  return {
    ...(await vi.importActual<typeof DeviceClock>('@/shared/lib/device-clock')),
    deviceNow: now,
    deviceTimeZone: () => zone,
    deviceNowMinutes: () => minutesIn(zone, now()),
  };
}
