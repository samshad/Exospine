import type { CivilDate } from '../dates/civil-date';
import { compareCurrencyCodes, type CurrencyCode } from '../money/currency-code';
import type { TotalAmount } from '../money/total-amount';
import { balanceMovement } from './counting';
import { type Entry, toCountableEntry } from './entry';

/** What one day moved in one currency. */
export interface DayNet {
  readonly currency: CurrencyCode;
  readonly amount: TotalAmount;
}

/** One calendar day of a date-sorted list. `nets`: balance movement per currency, A to Z (a Transfer counts both halves); null while more pages may continue the day, and for a day of only Transfers (D23); empty when nothing that day is Posted. */
export interface DayGroup<T> {
  readonly date: CivilDate;
  readonly items: readonly T[];
  readonly nets: readonly DayNet[] | null;
}

const byCurrency = (a: DayNet, b: DayNet): number => compareCurrencyCodes(a.currency, b.currency);

/** Cuts a newest- or oldest-first list into days. `entriesOf` gives an item's Entries, the first dating it; `hasMore` says more pages follow, so the last day may be incomplete. */
export function groupByDay<T>(
  items: readonly T[],
  entriesOf: (item: T) => readonly [Entry, ...Entry[]],
  hasMore: boolean,
): DayGroup<T>[] {
  const days: { date: CivilDate; items: T[] }[] = [];
  for (const item of items) {
    const date = entriesOf(item)[0].occurredOn;
    const last = days.at(-1);
    if (last?.date === date) last.items.push(item);
    else days.push({ date, items: [item] });
  }
  return days.map((day, index) => {
    const entries = day.items.flatMap((item) => entriesOf(item));
    const partial = hasMore && index === days.length - 1;
    const onlyTransfers = entries.every((entry) => entry.kind === 'transfer');
    const movement = balanceMovement(entries.map((entry) => toCountableEntry(entry, null)));
    const nets =
      partial || onlyTransfers
        ? null
        : [...movement].map(([currency, amount]) => ({ currency, amount })).sort(byCurrency);
    return { date: day.date, items: day.items, nets };
  });
}
