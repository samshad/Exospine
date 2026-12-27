import { standardEntry, USD } from '../../__tests__/standard-entry-fixtures';
import { type CivilDate, type EntryId, type ListRow, type MinorUnits } from '@/domain';
import { describe, expect, it } from 'vitest';

import { buildEntryListItems, listTooLarge } from '../entry-list-items';

const day = (value: string) => value as CivilDate;
const row = (id: string, date: string, amount: number): ListRow => ({
  type: 'entry',
  entry: standardEntry({ id: id as EntryId, occurredOn: day(date), amount: amount as MinorUnits }),
});

const TODAY = day('2026-12-12');

describe('buildEntryListItems', () => {
  const rows = [row('a', '2026-12-12', 100), row('b', '2026-12-11', 200)];

  it('shows each day net once every row is loaded', () => {
    const days = buildEntryListItems(rows, 'newest', TODAY, false).filter((i) => i.type === 'day');
    expect(days.map((d) => d.nets.length)).toEqual([1, 1]);
  });

  it('shows no net for the last day while more pages exist', () => {
    const days = buildEntryListItems(rows, 'oldest', TODAY, true).filter((i) => i.type === 'day');
    expect(days.map((d) => d.nets.length)).toEqual([1, 0]);
  });

  it('is a flat list with no day headers for the other sorts', () => {
    for (const sort of ['largest', 'smallest', 'title'] as const) {
      const items = buildEntryListItems(rows, sort, TODAY, false);
      expect(items.map((i) => i.type)).toEqual(['entry', 'entry']);
    }
  });

  it('shows no net on a day holding only Transfers (D23), but counts them beside other rows', () => {
    const from = standardEntry({ id: 'f' as EntryId, kind: 'transfer', amount: 500 as MinorUnits });
    const to = standardEntry({
      id: 't' as EntryId,
      kind: 'transfer',
      direction: 'inflow',
      amount: 500 as MinorUnits,
    });
    const items = buildEntryListItems([{ type: 'transfer', from, to }], 'newest', TODAY, false);
    expect(items[0]).toMatchObject({ type: 'day', nets: [] });
    expect(items).toHaveLength(2);
    const mixed = buildEntryListItems(
      [{ type: 'transfer', from, to }, row('x', '2026-12-12', 100)],
      'newest',
      TODAY,
      false,
    );
    expect(mixed[0]).toMatchObject({ type: 'day', nets: [{ currency: USD, amount: -100 }] });
  });
});

describe('listTooLarge', () => {
  const big = (id: string): ListRow => ({
    type: 'entry',
    entry: standardEntry({
      id: id as EntryId,
      occurredOn: TODAY,
      direction: 'inflow',
      amount: 9_000_000_000_000_000 as MinorUnits,
    }),
  });

  it('finds a too-large day Net', () => {
    const fine = buildEntryListItems([row('a', '2026-12-12', 100)], 'newest', TODAY, false);
    const large = buildEntryListItems([big('x'), big('y')], 'newest', TODAY, false);
    expect(listTooLarge(fine)).toBe(false);
    expect(listTooLarge(large)).toBe(true);
  });
});
