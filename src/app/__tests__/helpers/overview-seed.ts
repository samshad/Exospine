import { testEntry } from '@/db/testing';
import type { CivilDate, EntryId, MinorUnits } from '@/domain';

const day = (value: string) => value as CivilDate;

/** A waiting (Upcoming) Entry titled by its id, due 2026-12-10; `over` overrides any field. */
export const waiting = (id: string, over = {}) =>
  testEntry({
    id: id as EntryId,
    title: id,
    status: 'scheduled',
    scheduleKind: 'upcoming',
    occurredOn: day('2026-12-10'),
    dueOn: day('2026-12-10'),
    ...over,
  });

/** A waiting Entry with its own title, due on `dueOn`. */
export const waitingDue = (id: string, title: string, dueOn: string, over = {}) =>
  waiting(id, { title, occurredOn: day(dueOn), dueOn: day(dueOn), ...over });

/** A monthly Subscription (a $412.00 cost) due 2026-12-20, titled by its id. */
export const series = (id: string, over = {}) =>
  waiting(id, {
    scheduleKind: 'subscription',
    occurredOn: day('2026-12-20'),
    dueOn: day('2026-12-20'),
    repeatEvery: 1,
    repeatUnit: 'monthly',
    seriesId: id,
    seriesOn: day('2026-12-20'),
    amount: 41200 as MinorUnits,
    ...over,
  });
