import { isWholeNumberInRange } from '../whole-number';

/** The Cycle start day until one is chosen: day 1, so a Cycle is the calendar month. */
export const DEFAULT_CYCLE_START_DAY = 1;

const FIRST_START_DAY = 1;
const LAST_START_DAY = 31;

/** The days a Cycle can start on: 1 to 31. */
export const CYCLE_START_DAYS: readonly number[] = Array.from(
  { length: LAST_START_DAY - FIRST_START_DAY + 1 },
  (_, i) => i + FIRST_START_DAY,
);

/** True for a whole day 1 to 31: the one check for reading and writing the Cycle start day. */
export function isCycleStartDay(day: number): boolean {
  return isWholeNumberInRange(day, FIRST_START_DAY, LAST_START_DAY);
}

/** The stored Cycle start day; no row, a non-whole number or one outside 1 to 31 reads as 1. */
export function parseCycleStartDay(text: string | undefined): number {
  const day = text === undefined ? Number.NaN : Number(text);
  return isCycleStartDay(day) ? day : DEFAULT_CYCLE_START_DAY;
}
