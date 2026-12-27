import {
  HOME_BOOK_ID,
  minorUnits,
  parseEntryId,
  utcMillis,
  type Book,
  type Entry,
  type EntryId,
} from '../..';
import { account, day, standardEntry } from '../../__tests__/standard-entry-fixtures';

export const id = (text: string): EntryId => {
  const r = parseEntryId(text);
  if (!r.ok) throw new Error('fixture');
  return r.value;
};

/** A waiting monthly Subscription due Feb 5, 2027. */
export function waiting(over: Partial<Entry> = {}): Entry {
  const amount = minorUnits(1200);
  if (!amount.ok) throw new Error('fixture');
  return standardEntry({
    id: id('w1'),
    amount: amount.value,
    status: 'scheduled',
    scheduleKind: 'subscription',
    occurredOn: day('2027-02-05'),
    dueOn: day('2027-02-05'),
    repeatEvery: 1,
    repeatUnit: 'monthly',
    seriesId: 'w1',
    ...over,
  });
}

/** Both halves of a waiting Transfer. */
export function waitingTransfer(group: string, over: Partial<Entry> = {}): Entry[] {
  const other = { ...over, transferGroup: group, kind: 'transfer' as const };
  return [
    waiting({ ...other, id: id(`${group}-out`) }),
    waiting({ ...other, id: id(`${group}-in`), direction: 'inflow', accountId: account().id }),
  ];
}

/** A fresh id source: n1, n2, and so on. */
export function idSource(): () => EntryId {
  let count = 0;
  return () => {
    count += 1;
    return id(`n${String(count)}`);
  };
}

export const NOW = utcMillis(5_000);

export const homeBook = (over: Partial<Book> = {}): Book => ({
  id: HOME_BOOK_ID,
  name: 'Home',
  kind: 'personal',
  colour: null,
  icon: null,
  sortOrder: 0,
  isDefault: true,
  isArchived: false,
  ...over,
});

export { account, day };
