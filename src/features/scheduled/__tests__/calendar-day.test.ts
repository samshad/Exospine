import { testEntry, testTransfer } from '@/db/testing';
import type {
  AccountId,
  Category,
  CategoryId,
  CivilDate,
  Entry,
  EntryId,
  MinorUnits,
} from '@/domain';
import { describe, expect, it } from 'vitest';

import { buildDay } from '../model/calendar-day';
import { buildMonth, monthRangeOf } from '../model/calendar-month';

const day = (value: string) => value as CivilDate;
const id = (value: string) => value as EntryId;
const groceries: Category = {
  id: 'cat-groceries' as CategoryId,
  name: 'Groceries',
  kind: 'expense',
  parentId: null,
  colour: null,
  icon: null,
  emoji: null,
  sortOrder: 0,
  isArchived: false,
};
const range = monthRangeOf(day('2026-12-01'));

function build(rows: readonly Entry[], waiting: readonly Entry[] = [], date = '2026-12-04') {
  const model = buildMonth({
    range,
    rows,
    waiting,
    categories: [groceries],
    main: null,
    chip: null,
    weekStart: 1,
  });
  return buildDay({
    date: day(date),
    today: day('2026-12-12'),
    cell: model.cells.find((cell) => cell?.date === date) ?? null,
    currency: model.currency,
    rows,
    waiting,
    categories: [groceries],
    accounts: [],
  });
}

describe('buildDay', () => {
  it('lists a Skipped row labelled Skipped and leaves it out of the totals (story 87)', () => {
    const card = build([
      testEntry({
        id: id('lunch'),
        occurredOn: day('2026-12-04'),
        categoryId: groceries.id,
        amount: 1200 as MinorUnits,
      }),
      testEntry({
        id: id('gym'),
        occurredOn: day('2026-12-04'),
        categoryId: groceries.id,
        amount: 777 as MinorUnits,
        status: 'skipped',
      }),
    ]);
    expect(card.rows.map((row) => [row.entry.id, row.tag])).toEqual([
      ['lunch', null],
      ['gym', 'Skipped'],
    ]);
    expect(card.spending).toBe(1200);
  });

  it('lists a Transfer once, from the From half (story 76)', () => {
    const [out, into] = testTransfer('tg', 'a1' as AccountId, 'a2' as AccountId, {
      occurredOn: day('2026-12-04'),
    });
    const card = build([into, out]);
    expect(card.rows).toHaveLength(1);
    expect(card.rows[0]?.pair).not.toBeNull();
    expect(card.rows[0]?.entry.direction).toBe('outflow');
  });

  it('shows a Planned item with its stored id and has no rows on an empty day (story 86)', () => {
    const bill = testEntry({
      id: id('bill'),
      status: 'scheduled',
      scheduleKind: 'upcoming',
      dueOn: day('2026-12-20'),
      occurredOn: day('2026-12-20'),
    });
    const card = build([], [bill], '2026-12-20');
    expect(card.rows.map((row) => [row.openId, row.tag])).toEqual([['bill', 'Planned']]);
    expect(build([]).rows).toEqual([]);
    expect(build([]).label).toBe('Dec 4, 2026');
  });
  it('shows a projected Planned row on the card date, not the stored due date', () => {
    const weekly = testEntry({
      id: id('gym'),
      status: 'scheduled',
      scheduleKind: 'repeating',
      dueOn: day('2026-12-05'),
      occurredOn: day('2026-12-05'),
      repeatEvery: 1,
      repeatUnit: 'weekly',
      seriesId: 'gym',
    });
    const card = build([], [weekly], '2026-12-12');
    expect(card.rows.map((row) => [row.openId, row.tag])).toEqual([['gym', 'Planned']]);
    expect(card.rows[0]?.entry.occurredOn).toBe('2026-12-12');
    expect(card.rows[0]?.entry.dueOn).toBe('2026-12-12');
  });
});
