import { testEntry } from '@/db/testing';
import type { CivilDate, Entry, EntryId } from '@/domain';

/** A waiting monthly Subscription due `dueOn` (the one kind auto-pay pays by default). */
export function sub(id: string, dueOn: string, over: Partial<Entry> = {}): Entry {
  return testEntry({
    id: id as EntryId,
    title: id,
    status: 'scheduled',
    scheduleKind: 'subscription',
    occurredOn: dueOn as CivilDate,
    dueOn: dueOn as CivilDate,
    repeatEvery: 1,
    repeatUnit: 'monthly',
    seriesId: id,
    seriesOn: dueOn as CivilDate,
    ...over,
  });
}

/** `status due_on` of every row, in due order: what a run left behind. */
export const stateOf = (rows: readonly { status: unknown; due_on: unknown }[]) =>
  [...rows]
    .map((row) => `${String(row.status)} ${String(row.due_on)}`)
    .sort((a, b) => a.slice(a.indexOf(' ')).localeCompare(b.slice(b.indexOf(' '))));
