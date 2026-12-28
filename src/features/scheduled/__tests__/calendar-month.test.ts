import { TooltipProvider } from '@/components/ui/tooltip';
import { testEntry, testTransfer } from '@/db/testing';
import type {
  AccountId,
  Category,
  CategoryId,
  CivilDate,
  CurrencyCode,
  Entry,
  MinorUnits,
} from '@/domain';
import { render, screen, within } from '@testing-library/react';
import { createElement } from 'react';
import { MemoryRouter } from 'react-router';
import { describe, expect, it } from 'vitest';

import { CalendarView } from '../components/CalendarView';
import { buildDay, type CalendarDayPage } from '../model/calendar-day';
import { buildMonth, monthRangeOf } from '../model/calendar-month';

const day = (value: string) => value as CivilDate;
const code = (value: string) => value as CurrencyCode;
const range = monthRangeOf(day('2026-12-01'));

const category = (id: string, kind: Category['kind']): Category => ({
  id: id as CategoryId,
  name: id,
  kind,
  parentId: null,
  colour: null,
  icon: null,
  emoji: null,
  sortOrder: 0,
  isArchived: false,
});
const categories = [category('cat-groceries', 'expense'), category('cat-pay', 'income')];

function month(
  over: {
    rows?: Entry[];
    waiting?: Entry[];
    chip?: CurrencyCode | null;
    weekStart?: number;
  } = {},
) {
  return buildMonth({
    range,
    rows: over.rows ?? [],
    waiting: over.waiting ?? [],
    categories,
    main: code('CAD'),
    chip: over.chip ?? null,
    weekStart: over.weekStart ?? 1,
  });
}

const cellOn = (model: ReturnType<typeof month>, date: string) => {
  const cell = model.cells.find((item) => item?.date === day(date));
  if (cell === undefined || cell === null) throw new Error(`no cell ${date}`);
  return cell;
};

const rent = (over: Partial<Entry> = {}) =>
  testEntry({
    id: 'rent' as Entry['id'],
    title: 'Rent',
    status: 'scheduled',
    scheduleKind: 'repeating',
    dueOn: day('2026-11-01'),
    occurredOn: day('2026-11-01'),
    repeatEvery: 1,
    repeatUnit: 'monthly',
    seriesId: 'rent',
    seriesDay: 1,
    ...over,
  });

describe('a waiting Balance Correction is not planned (#714)', () => {
  const correction = rent({
    id: 'count' as Entry['id'],
    seriesId: 'count',
    kind: 'balance-correction',
    currency: code('USD'),
  });

  it('gives a month with only that one no planned item and no currency', () => {
    const model = month({ waiting: [correction] });
    expect(model.cells.flatMap((cell) => cell?.planned ?? [])).toEqual([]);
    expect(model.currency).toBeNull();
  });

  it('adds no chip for its currency beside a real waiting cost', () => {
    const model = month({ waiting: [rent(), correction] });
    expect(model.currencies).toEqual([]);
    expect(cellOn(model, '2026-12-01').planned).toEqual([{ id: 'rent', title: 'Rent' }]);
  });
});

const noop = () => undefined;
function pageOf(
  over: Partial<CalendarDayPage> & { status: CalendarDayPage['status'] },
): CalendarDayPage {
  return {
    retry: noop,
    today: day('2026-12-12'),
    month: range.from,
    selected: day('2026-12-12'),
    model: month(),
    previousMonth: noop,
    nextMonth: noop,
    goToday: noop,
    pickMonth: noop,
    selectDay: noop,
    selectCurrency: noop,
    books: [],
    day: {
      date: day('2026-12-12'),
      label: 'Today',
      currency: null,
      income: null,
      spending: null,
      rows: [],
    },
    ...over,
  };
}

const show = (page: CalendarDayPage) =>
  render(
    createElement(
      TooltipProvider,
      null,
      createElement(MemoryRouter, null, createElement(CalendarView, { page })),
    ),
  );

describe('buildMonth', () => {
  it('starts the weeks on the preferred day: Sunday moves December 1st to the third column', () => {
    const sunday = month({ weekStart: 0 });
    // Dec 1, 2026 is a Tuesday: two blanks before it when Sunday leads.
    expect(sunday.weekStart).toBe(0);
    expect(sunday.cells[2]?.date).toBe('2026-12-01');
    expect(sunday.cells[1]).toBeNull();
  });

  it('leaves a side out when the day has none of it (no zero Income line)', () => {
    const model = month({
      rows: [
        testEntry({
          id: 'a' as Entry['id'],
          occurredOn: day('2026-12-03'),
          amount: 1200 as MinorUnits,
        }),
      ],
    });
    expect(cellOn(model, '2026-12-03').income).toBeNull();
    expect(cellOn(model, '2026-12-03').spending).toBe(1200);
  });

  it('lays December 2026 out Monday first with blanks around it (story 76)', () => {
    const { cells } = month();
    expect(cells).toHaveLength(35);
    // Dec 1, 2026 is a Tuesday: one blank before it.
    expect(cells[0]).toBeNull();
    expect(cells[1]?.date).toBe('2026-12-01');
    expect(cells.filter((cell) => cell !== null)).toHaveLength(31);
  });

  it('totals each day by Realized income and spending, never Planned or Skipped (stories 76, 77, 87)', () => {
    const model = month({
      rows: [
        testEntry({
          id: 'a' as Entry['id'],
          occurredOn: day('2026-12-03'),
          amount: 1200 as MinorUnits,
        }),
        testEntry({
          id: 'b' as Entry['id'],
          occurredOn: day('2026-12-03'),
          amount: 5000 as MinorUnits,
          direction: 'inflow',
          categoryId: 'cat-pay' as CategoryId,
        }),
        testEntry({ id: 'c' as Entry['id'], occurredOn: day('2026-12-03'), status: 'skipped' }),
      ],
      waiting: [rent({ dueOn: day('2026-12-03'), scheduleKind: 'upcoming' })],
    });
    const cell = cellOn(model, '2026-12-03');
    expect(cell.spending).toBe(1200);
    expect(cell.income).toBe(5000);
    expect(cell.planned).toHaveLength(1);
  });

  it('counts only the interest of a loan payment in Spending; its row keeps the full amount', () => {
    const payment = testEntry({
      id: 'pay' as Entry['id'],
      kind: 'loan-payment',
      occurredOn: day('2026-12-03'),
      amount: 88000 as MinorUnits,
      loanInterestAmount: 4667 as MinorUnits,
    });
    const cell = cellOn(month({ rows: [payment] }), '2026-12-03');
    expect(cell.spending).toBe(4667);
    const card = buildDay({
      date: day('2026-12-03'),
      today: day('2026-12-27'),
      cell,
      currency: null,
      rows: [payment],
      waiting: [],
      categories,
      accounts: [],
    });
    expect(card.spending).toBe(4667);
    expect(card.rows.map((row) => row.entry.amount)).toEqual([88000]);
  });

  it('projects a Series into later months, each date pointing at the stored id (stories 78, 79)', () => {
    const model = month({ waiting: [rent()] });
    expect(cellOn(model, '2026-12-01').planned).toEqual([{ id: 'rent', title: 'Rent' }]);
    expect(cellOn(model, '2026-12-02').planned).toEqual([]);
  });

  it('shows a Series once on a day its stored date and a projected date share (story 78)', () => {
    const moved = rent({ dueOn: day('2026-12-01'), seriesOn: day('2026-11-01') });
    expect(cellOn(month({ waiting: [moved] }), '2026-12-01').planned).toHaveLength(1);
  });

  it('stops projecting after the end date (story 79)', () => {
    const model = month({ waiting: [rent({ repeatEndOn: day('2026-11-30') })] });
    expect(cellOn(model, '2026-12-01').planned).toEqual([]);
  });

  it('shows a stored waiting Entry on its due date and a Transfer once (stories 77, 83)', () => {
    const [out, into] = testTransfer('tg', 'a' as AccountId, 'b' as AccountId, {
      occurredOn: day('2026-12-09'),
    });
    const model = month({
      rows: [out, into],
      waiting: [
        testEntry({
          id: 'w' as Entry['id'],
          status: 'scheduled',
          scheduleKind: 'upcoming',
          dueOn: day('2026-12-20'),
        }),
      ],
    });
    expect(cellOn(model, '2026-12-09').transfer).toBe(true);
    expect(cellOn(model, '2026-12-20').planned).toHaveLength(1);
  });

  it('plans a waiting Transfer once, as its From half, whichever half comes first', () => {
    const [out, into] = testTransfer('tw', 'a' as AccountId, 'b' as AccountId, {
      status: 'scheduled',
      scheduleKind: 'upcoming',
      dueOn: day('2026-12-21'),
    });
    const model = month({ waiting: [into, out] });
    expect(cellOn(model, '2026-12-21').planned).toEqual([{ id: out.id, title: out.title }]);
  });

  it('offers chips only for more than one currency, Main first, and marks the others foreign (stories 82, 83)', () => {
    const rows = [
      testEntry({ id: 'u' as Entry['id'], currency: code('USD'), occurredOn: day('2026-12-04') }),
      testEntry({ id: 'c' as Entry['id'], occurredOn: day('2026-12-04') }),
    ];
    const model = month({ rows });
    expect(model.currencies).toEqual(['CAD', 'USD']);
    expect(model.currency).toBe('CAD');
    expect(cellOn(model, '2026-12-04').foreign).toBe(true);
    const usd = month({ rows, chip: code('USD') });
    expect(usd.currency).toBe('USD');
    expect(cellOn(usd, '2026-12-04').spending).toBe(1200);
    expect(
      month({ rows: [testEntry({ id: 'c' as Entry['id'], occurredOn: day('2026-12-04') })] })
        .currencies,
    ).toEqual([]);
  });

  it('shows the grid with empty cells while the month loads (story 76)', () => {
    const page = pageOf({ status: 'loading' });
    show(page);
    expect(screen.getAllByRole('button', { name: /December \d+, 2026/ })).toHaveLength(31);
    expect(screen.queryByText('Spending')).toBeNull();
    expect(screen.queryByText('Could not load your entries.')).toBeNull();
  });

  it('heads the columns from the preferred first day, Sunday first (story 76)', () => {
    show(pageOf({ status: 'ready', model: month({ weekStart: 0 }) }));
    const heads = screen
      .getAllByText(/^(Mon|Tue|Wed|Thu|Fri|Sat|Sun)$/)
      .map((el) => el.textContent);
    expect(heads).toEqual(['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat']);
  });

  it('shows a cell amount whole or not at all, never cut by an ellipsis (story 76)', () => {
    const model = month({
      rows: [
        testEntry({
          id: 'big' as Entry['id'],
          occurredOn: day('2026-12-03'),
          amount: 320_000 as MinorUnits,
        }),
      ],
    });
    show(pageOf({ status: 'ready', model }));
    const cell = screen.getByRole('button', { name: /December 3, 2026/ });
    const line = within(cell).getByText('Spending');
    // The whole formatted amount is in the line; the line is not truncated by an ellipsis...
    expect(line).toHaveTextContent(/Spending\s*\$3,200\.00/);
    expect(line.className).not.toMatch(/truncate|text-ellipsis/);
    // ...and a line that does not fit wraps out of a clipped box rather than being cut mid-number.
    expect(line.parentElement).toHaveClass('flex-wrap', 'overflow-hidden');
  });

  it('shows no Income line on a day without income, and no amount line on a quiet day', () => {
    const model = month({
      rows: [
        testEntry({
          id: 'a' as Entry['id'],
          occurredOn: day('2026-12-03'),
          amount: 1200 as MinorUnits,
        }),
      ],
    });
    show(pageOf({ status: 'ready', model }));
    const busy = screen.getByRole('button', { name: /December 3, 2026/ });
    expect(within(busy).getByText('Spending')).toBeInTheDocument();
    expect(within(busy).queryByText('Income')).toBeNull();
    const quiet = screen.getByRole('button', { name: /December 4, 2026/ });
    expect(within(quiet).queryByText('Income')).toBeNull();
    expect(within(quiet).queryByText('Spending')).toBeNull();
  });
});
