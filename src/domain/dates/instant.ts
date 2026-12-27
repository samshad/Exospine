import { civilDate, type CivilDate } from './civil-date';

/** An instant: integer milliseconds since the Unix epoch, in UTC. */
export type UtcMillis = number & { readonly __brand: 'UtcMillis' };

export function utcMillis(n: number): UtcMillis {
  return n as UtcMillis;
}

interface WallClock {
  year: number;
  month: number;
  day: number;
  hour: number;
  minute: number;
  second: number;
}

/** The wall-clock fields of `timeZone` at instant `now`: the one Intl read behind `todayIn` and `msUntilMidnight`. */
function wallClockIn(now: UtcMillis, timeZone: string): WallClock {
  const parts = new Intl.DateTimeFormat('en-US', {
    timeZone,
    hourCycle: 'h23',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
  }).formatToParts(new Date(now));
  const pick = (type: string): number => Number(parts.find((part) => part.type === type)?.value);
  return {
    year: pick('year'),
    month: pick('month'),
    day: pick('day'),
    hour: pick('hour'),
    minute: pick('minute'),
    second: pick('second'),
  };
}

/**
 * The Civil Date on the wall calendar of `timeZone` at instant `now`.
 * Pure: the caller supplies both inputs; nothing is cached.
 */
export function todayIn(now: UtcMillis, timeZone: string): CivilDate {
  const { year, month, day } = wallClockIn(now, timeZone);
  const result = civilDate(year, month, day);
  if (!result.ok) throw new RangeError(`No calendar day for instant ${String(now)} in ${timeZone}`);
  return result.value;
}

/**
 * Milliseconds from `now` to the next midnight on the wall clock of `timeZone`, counted as 24 hours minus the
 * time already elapsed on that wall clock. On a 23- or 25-hour DST day this can be off by an hour; callers
 * re-read the clock rather than trust one long wait.
 */
export function msUntilMidnight(now: UtcMillis, timeZone: string): number {
  const { hour, minute, second } = wallClockIn(now, timeZone);
  const sinceMidnight = ((hour * 60 + minute) * 60 + second) * 1000 + (now % 1000);
  return 86_400_000 - sinceMidnight;
}
