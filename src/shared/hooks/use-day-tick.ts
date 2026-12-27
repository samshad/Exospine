import { deviceNow, deviceTimeZone } from '@/shared/lib/device-clock';
import { useEffect, useRef, useState } from 'react';

export interface DayTick {
  /** Milliseconds since the epoch, as read from the device clock. */
  now: number;
  timeZone: string;
}

const HOUR_MS = 3_600_000;

function read(): DayTick {
  return { now: deviceNow(), timeZone: deviceTimeZone() };
}

/**
 * The device clock and zone, read again at the next local midnight (checked hourly) and whenever the tab becomes
 * visible again. `msUntilNext` says how long until the next day starts (the caller owns that rule; it is read through a ref, so a new function each render never restarts the timer); raw values only,
 * callers turn them into dates.
 */
export function useDayTick(msUntilNext: (tick: DayTick) => number): DayTick {
  const [tick, setTick] = useState(read);
  const until = useRef(msUntilNext);
  useEffect(() => {
    until.current = msUntilNext;
  });

  useEffect(() => {
    // Each wait is capped at an hour and the clock re-read, so a 23- or 25-hour day (DST) still
    // ticks at the real midnight.
    const timer = setTimeout(
      () => {
        setTick(read());
      },
      Math.min(until.current(tick), HOUR_MS),
    );
    return () => {
      clearTimeout(timer);
    };
  }, [tick]);

  useEffect(() => {
    function onVisible() {
      if (document.visibilityState === 'visible') setTick(read());
    }
    document.addEventListener('visibilitychange', onVisible);
    return () => {
      document.removeEventListener('visibilitychange', onVisible);
    };
  }, []);

  return tick;
}
