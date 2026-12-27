/** The last second of a day: an Entry's `timeOfDay` runs from 0 to this. */
export const MAX_TIME_OF_DAY = 86_399;

const TIME_PATTERN = /^(\d{1,2}):(\d{2})(?::(\d{2}))?$/;
const pad = (n: number): string => String(n).padStart(2, '0');

/** Whole seconds since midnight for "H:MM" or "HH:MM", with optional ":SS"; spaces around it are ignored. Null for anything else, the empty text included. */
export function parseTimeOfDay(text: string): number | null {
  const match = TIME_PATTERN.exec(text.trim());
  if (!match) return null;
  const [, h, m, s] = match;
  const hours = Number(h);
  const minutes = Number(m);
  const seconds = Number(s ?? '0');
  if (hours > 23 || minutes > 59 || seconds > 59) return null;
  return hours * 3600 + minutes * 60 + seconds;
}

const AM_PM = /\s*([ap])m$/i;

/** `parseTimeOfDay` for a clock that may end in AM or PM, which needs an hour from 1 to 12. */
export function parseClockTime(text: string): number | null {
  const half = AM_PM.exec(text);
  if (!half) return parseTimeOfDay(text);
  const seconds = parseTimeOfDay(text.slice(0, half.index));
  if (seconds === null || seconds < 3600 || seconds >= 13 * 3600) return null;
  return (seconds % (12 * 3600)) + (half[1]?.toLowerCase() === 'p' ? 12 * 3600 : 0);
}

/** "HH:MM", or "HH:MM:SS" when the seconds are not zero (the CSV `time` column). */
export function formatTimeOfDay(seconds: number): string {
  const hoursMinutes = `${pad(Math.floor(seconds / 3600))}:${pad(Math.floor((seconds % 3600) / 60))}`;
  return seconds % 60 === 0 ? hoursMinutes : `${hoursMinutes}:${pad(seconds % 60)}`;
}

/** "HH:MM" with the seconds dropped: the value of a time input. */
export function formatTimeOfDayToMinute(seconds: number): string {
  return formatTimeOfDay(seconds - (seconds % 60));
}
