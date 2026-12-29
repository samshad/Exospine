import { oneOf } from '../one-of';
import { type Entry, SCHEDULE_KINDS } from './entry';
import { isLoanKind } from './entry-facts';
import type { EntryFilter, EntryFilterType } from './entry-filter';

/** A schedule type takes every kind; "Normal" is a Standard Entry that never came from a schedule. */
function isOfType(e: Entry, type: EntryFilterType): boolean {
  if (type === 'normal') return e.kind === 'standard' && e.scheduleKind === null;
  const schedule = oneOf(SCHEDULE_KINDS, type);
  if (schedule !== null) return e.scheduleKind === schedule;
  if (type === 'loan') return isLoanKind(e.kind);
  return e.kind === type;
}

/** Any chosen Entry type. */
export function matchesType(e: Entry, f: EntryFilter): boolean {
  return f.types.length === 0 || f.types.some((type) => isOfType(e, type));
}

/** Any chosen paid status. None chosen is no condition here: the Posted default belongs to the reads. */
export function matchesStatus(e: Entry, f: EntryFilter): boolean {
  return f.statuses.length === 0 || f.statuses.includes(e.status);
}
