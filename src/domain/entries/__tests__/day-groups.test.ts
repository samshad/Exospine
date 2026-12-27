import { describe, expect, it } from 'vitest';

import { type Entry, groupByDay, minorUnits, newTransfer, parseEntryId } from '../..';
import { day, EUR, standardEntry } from '../../__tests__/standard-entry-fixtures';
import { input, must } from './transfer-fixtures';

const one = (entry: Entry): readonly [Entry] => [entry];
type Row = readonly [Entry, ...Entry[]];

const a = standardEntry({
  id: must(parseEntryId('a')),
  direction: 'inflow',
  amount: must(minorUnits(5000)),
});
const b = standardEntry({
  id: must(parseEntryId('b')),
  currency: EUR,
  amount: must(minorUnits(100)),
});
const c = standardEntry({
  id: must(parseEntryId('c')),
  occurredOn: day('2026-12-11'),
});

describe('groupByDay', () => {
  it('cuts the list into days and nets each day per currency, A to Z', () => {
    const groups = groupByDay([a, b, c], one, false);
    expect(groups.map((g) => g.date)).toEqual(['2026-12-12', '2026-12-11']);
    expect(groups.map((g) => g.nets)).toEqual([
      [
        { currency: 'EUR', amount: -100 },
        { currency: 'USD', amount: 5000 },
      ],
      [{ currency: 'USD', amount: -1250 }],
    ]);
  });

  it('leaves the last day without nets while more pages may continue it', () => {
    const groups = groupByDay([a, b, c], one, true);
    expect(groups[0]?.nets).not.toBeNull();
    expect(groups[1]?.nets).toBeNull();
  });

  it('gives no nets to a day of only Transfers, and counts both halves beside other Entries (D23)', () => {
    const [out, into] = must(newTransfer(input()));
    const pairOnly: Row[] = [[out, into]];
    expect(groupByDay(pairOnly, (row) => row, false)[0]?.nets).toBeNull();

    const mixed: Row[] = [[out, into], [standardEntry()]];
    expect(groupByDay(mixed, (row) => row, false)[0]?.nets).toEqual([
      { currency: 'USD', amount: -1250 },
    ]);
  });

  it('gives an empty net list to a day with nothing Posted', () => {
    expect(groupByDay([standardEntry({ status: 'scheduled' })], one, false)[0]?.nets).toEqual([]);
  });
  it('gives a too-large day Net', () => {
    const big = (id: string) =>
      standardEntry({
        id: must(parseEntryId(id)),
        direction: 'inflow',
        amount: must(minorUnits(Number.MAX_SAFE_INTEGER)),
      });
    const [group] = groupByDay([big('x'), big('y')], one, false);
    expect(group?.nets).toEqual([{ currency: 'USD', amount: 'too-large' }]);
  });
});
