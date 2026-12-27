import { type CivilDate, type Entry, type EntryId, minorUnits, utcMillis } from '@/domain';

import { binEntry } from '../testing/bin-fixture';

export const day = (value: string) => value as CivilDate;
export const eid = (value: string) => value as EntryId;

/** A waiting monthly Repeating bill due `dueOn`, in the Cash Account. */
export function bill(id: string, dueOn: string, over: Partial<Entry> = {}): Entry {
  return binEntry(id, {
    status: 'scheduled',
    scheduleKind: 'repeating',
    occurredOn: day(dueOn),
    dueOn: day(dueOn),
    repeatEvery: 1,
    repeatUnit: 'monthly',
    seriesId: id,
    seriesOn: null,
    seriesDay: Number(dueOn.slice(8)),
    ...over,
  });
}

/** A waiting Upcoming Entry due `dueOn` (no repeat). */
export const upcoming = (id: string, dueOn: string, over: Partial<Entry> = {}): Entry =>
  binEntry(id, {
    status: 'scheduled',
    scheduleKind: 'upcoming',
    occurredOn: day(dueOn),
    dueOn: day(dueOn),
    ...over,
  });

export const amountOf = (value: number) => {
  const result = minorUnits(value);
  if (!result.ok) throw new Error('fixture');
  return result.value;
};

export const stamp = (value: number) => utcMillis(value);
