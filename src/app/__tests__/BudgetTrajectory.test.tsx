import { entrySeed, testEntry } from '@/db/testing';
import { budgetStatement, testBudget } from '@/db/testing/budget-fixture';
import type { Budget, BudgetId, CategoryId, CivilDate, EntryId, MinorUnits } from '@/domain';
import type * as BudgetsDb from '@/db/budgets';
import { moneyText } from '@/test/money-text';
import { act, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { ONBOARDED, renderApp } from './helpers/render-app';

const chartRead = vi.hoisted(() => ({ fail: false }));

vi.mock('@/shared/lib/device-clock', async () =>
  (await import('@/test/mock-device-clock')).deviceClockMock(),
);
vi.mock('@/db/budgets', async (importOriginal) => {
  const actual = await importOriginal<typeof BudgetsDb>();
  return {
    ...actual,
    useBudgetDayTotals: (...args: Parameters<typeof actual.useBudgetDayTotals>) => {
      const queries = actual.useBudgetDayTotals(...args);
      return chartRead.fail
        ? queries.map((query) => ({
            ...query,
            isError: true,
            isSuccess: false,
            data: undefined,
          }))
        : queries;
    },
  };
});

beforeEach(() => {
  chartRead.fail = false;
  vi.useFakeTimers({ shouldAdvanceTime: true });
  vi.setSystemTime(new Date('2026-12-12T15:00:00Z')); // Dec 12, 11:00 in Halifax
});
afterEach(() => {
  vi.useRealTimers();
});

const date = (text: string) => text as CivilDate;
const FOOD: Partial<Budget> = {
  id: 'food' as BudgetId,
  name: 'Food',
  startDate: date('2026-10-01'),
};
const spent = (id: string, cents: number, day: string, extra = {}) =>
  testEntry({
    id: id as EntryId,
    categoryId: 'cat-groceries' as CategoryId,
    occurredOn: date(day),
    amount: cents as MinorUnits,
    ...extra,
  });
const THIS_MONTH = () =>
  entrySeed([spent('e1', 12000, '2026-12-03'), spent('e2', 4000, '2026-12-05')]);

function open(entries: ReturnType<typeof entrySeed>, budget: Partial<Budget> = FOOD) {
  return renderApp({
    path: '/plan/budgets/food',
    seed: [...ONBOARDED, budgetStatement(testBudget(budget)), ...entries],
  });
}

const card = (name = 'Spending trajectory') => screen.findByRole('region', { name });
const days = (region: HTMLElement) =>
  within(within(region).getByRole('group', { name: /trajectory/ })).getAllByRole('button');
const block = (region: HTMLElement) =>
  within(region).getByRole('group', { name: /trajectory/ }).parentElement?.parentElement;
const cellsOf = (row: HTMLElement | undefined) =>
  [...(row?.children ?? [])].map((cell) => cell.textContent);

describe('Trajectory card (stories 100, 108)', () => {
  it('is titled by Side and draws a day-numbered chart with the Budget limit line', async () => {
    open(THIS_MONTH());
    const region = await card();
    const points = days(region);
    expect(points).toHaveLength(12);
    expect(points[0]).toHaveAccessibleName('Day 1, $0.00 CAD');
    expect(points[2]).toHaveAccessibleName('Day 3, $120.00 CAD');
    expect(points[11]).toHaveAccessibleName('Day 12, $160.00 CAD');
    const line = within(region).getByTestId('reference-line').querySelector('line');
    expect(line).toHaveAttribute('stroke-dasharray');
    expect(within(region).getAllByRole('listitem')[0]).toHaveTextContent('Budget limit');
  });

  it('reads out today by default and the hovered day while a point is highlighted (D3)', async () => {
    const user = userEvent.setup({ advanceTimers: vi.advanceTimersByTime });
    open(THIS_MONTH());
    const region = await card();
    const range = 'Dec 1, 2026 – Dec 31, 2026';
    expect(within(region).getByText(`Day 12 · ${range} $160.00 CAD`)).toHaveAttribute(
      'aria-hidden',
      'true',
    );
    const dayThree = within(region).getByRole('button', { name: /^Day 3,/ });
    await user.hover(dayThree);
    expect(within(region).getByText(`Day 3 · ${range} $120.00 CAD`)).toBeInTheDocument();
    await user.unhover(dayThree);
    expect(within(region).getByText(`Day 12 · ${range} $160.00 CAD`)).toBeInTheDocument();
  });

  it('says Earning trajectory for an Income Budget', async () => {
    open(entrySeed([spent('in1', 5000, '2026-12-02', { direction: 'inflow' })]), {
      ...FOOD,
      side: 'income',
    });
    expect(await card('Earning trajectory')).toBeVisible();
  });

  it('has a table with Day first, a row per day and the running total', async () => {
    open(THIS_MONTH());
    const table = within(await card()).getByRole('table', { name: 'Spending trajectory' });
    const headers = within(table)
      .getAllByRole('columnheader')
      .map((h) => h.textContent);
    expect(headers).toEqual(['Day', 'Dec 1, 2026 \u2013 Dec 31, 2026']);
    const rows = within(table).getAllByRole('row');
    expect(rows).toHaveLength(13);
    expect(cellsOf(rows[3])).toEqual(['3', '$120.00 CAD']);
    expect(cellsOf(rows[5])).toEqual(['5', '$160.00 CAD']);
    expect(cellsOf(rows[12])).toEqual(['12', '$160.00 CAD']);
  });

  it('shows a refund day below zero in Daily values and drops the limit line', async () => {
    const user = userEvent.setup({ advanceTimers: vi.advanceTimersByTime });
    open(entrySeed([spent('r1', 3000, '2026-12-04', { direction: 'inflow' })]));
    const region = await card();
    await user.click(within(region).getByRole('radio', { name: 'Daily' }));
    await waitFor(() => {
      expect(within(region).queryByTestId('reference-line')).not.toBeInTheDocument();
    });
    const table = within(region).getByRole('table', { name: 'Spending trajectory' });
    expect(cellsOf(within(table).getAllByRole('row')[4])).toEqual([
      '4',
      moneyText('\u2212$30.00 CAD'),
    ]);
  });

  it('keeps the chart block the same height with Prior periods on or off (§10 item 13)', async () => {
    const user = userEvent.setup({ advanceTimers: vi.advanceTimersByTime });
    open(THIS_MONTH());
    const region = await card();
    const before = block(region)?.style.minHeight;
    expect(before).toBe('260px');
    await user.click(within(region).getByRole('button', { name: 'Prior periods' }));
    await waitFor(() => {
      expect(within(region).getByRole('button', { name: 'Prior periods' })).toHaveAttribute(
        'aria-pressed',
        'true',
      );
    });
    expect(block(region)?.style.minHeight).toBe(before);
  });
});

describe('Trajectory toggles (story 100)', () => {
  it('saves values, range and Prior periods across a remount, and labels dashed prior lines by range', async () => {
    const user = userEvent.setup({ advanceTimers: vi.advanceTimersByTime });
    const view = open(
      entrySeed([
        spent('n1', 9000, '2026-11-02'),
        spent('o1', 7000, '2026-10-02'),
        spent('d1', 5000, '2026-12-02'),
      ]),
    );
    const region = await card();
    await user.click(within(region).getByRole('radio', { name: 'Daily' }));
    await user.click(within(region).getByRole('radio', { name: 'Full period' }));
    await user.click(within(region).getByRole('button', { name: 'Prior periods' }));
    const table = within(region).getByRole('table', { name: 'Spending trajectory' });
    await waitFor(() => {
      expect(
        within(table)
          .getAllByRole('columnheader')
          .map((h) => h.textContent),
      ).toEqual([
        'Day',
        'Dec 1, 2026 \u2013 Dec 31, 2026',
        'Nov 1, 2026 \u2013 Nov 30, 2026',
        'Oct 1, 2026 \u2013 Oct 31, 2026',
      ]);
    });
    expect(within(table).getAllByRole('row')).toHaveLength(32);
    const dashed = [...region.querySelectorAll('path[stroke-dasharray]')];
    expect(dashed).toHaveLength(2);

    await act(async () => {
      await view.router.navigate('/plan/budgets');
    });
    await act(async () => {
      await view.router.navigate('/plan/budgets/food');
    });
    const again = await card();
    expect(await within(again).findByRole('radio', { name: 'Daily', checked: true })).toBeVisible();
    expect(within(again).getByRole('radio', { name: 'Full period', checked: true })).toBeVisible();
    expect(within(again).getByRole('button', { name: 'Prior periods' })).toHaveAttribute(
      'aria-pressed',
      'true',
    );
  });

  it('cuts the prior lines at today in To today and runs them to the end in Full period', async () => {
    const user = userEvent.setup({ advanceTimers: vi.advanceTimersByTime });
    open(entrySeed([spent('n1', 9000, '2026-11-20'), spent('d1', 5000, '2026-12-02')]));
    const region = await card();
    await user.click(within(region).getByRole('button', { name: 'Prior periods' }));
    await waitFor(() => {
      expect(within(region).getAllByRole('columnheader')).toHaveLength(4);
    });
    const table = within(region).getByRole('table', { name: 'Spending trajectory' });
    expect(within(table).getAllByRole('row')).toHaveLength(13);
    expect(cellsOf(within(table).getAllByRole('row')[12])[2]).toBe('$0.00 CAD');
    await user.click(within(region).getByRole('radio', { name: 'Full period' }));
    await waitFor(() => {
      expect(within(table).getAllByRole('row')).toHaveLength(32);
    });
    expect(cellsOf(within(table).getAllByRole('row')[25])).toEqual([
      '25',
      '',
      '$90.00 CAD',
      '$0.00 CAD',
    ]);
  });

  it('hides Prior periods for a one-time Budget and keeps Full period', async () => {
    open(THIS_MONTH(), {
      ...FOOD,
      periodUnit: 'custom',
      startDate: date('2026-12-01'),
      endDate: date('2026-12-31'),
    });
    const region = await card();
    expect(within(region).queryByRole('button', { name: 'Prior periods' })).not.toBeInTheDocument();
    expect(within(region).getByRole('radio', { name: 'Full period' })).toBeEnabled();
    // Two rows of the key: the Budget limit and the period, one under the other on a phone.
    expect(block(region)?.style.minHeight).toBe('220px');
  });

  it('hides Prior periods for an ongoing Budget and disables Full period', async () => {
    open(THIS_MONTH(), { ...FOOD, periodUnit: 'custom', startDate: date('2026-12-01') });
    const region = await card();
    expect(within(region).queryByRole('button', { name: 'Prior periods' })).not.toBeInTheDocument();
    expect(within(region).getByRole('radio', { name: 'Full period' })).toBeDisabled();
    expect(days(region)).toHaveLength(12);
  });
});

describe('Trajectory card states (plan §3)', () => {
  it('shows LoadError inside the card when the read fails, and Retry loads it', async () => {
    chartRead.fail = true;
    const user = userEvent.setup({ advanceTimers: vi.advanceTimersByTime });
    open(THIS_MONTH());
    const region = await card();
    expect(within(region).getByRole('alert')).toHaveTextContent('Could not load the budget.');
    chartRead.fail = false;
    await user.click(within(region).getByRole('button', { name: 'Retry' }));
    expect(await within(region).findByRole('group', { name: 'Spending trajectory' })).toBeVisible();
  });

  it('shows the too-large notice instead of a chart', async () => {
    open(
      entrySeed([
        spent('big1', Number.MAX_SAFE_INTEGER, '2026-12-02'),
        spent('big2', Number.MAX_SAFE_INTEGER, '2026-12-03'),
      ]),
    );
    const region = await card();
    expect(within(region).getByRole('status')).toBeVisible();
    expect(within(region).queryByRole('group')).not.toBeInTheDocument();
  });

  it('grows the To today axis at midnight (story 59)', async () => {
    vi.setSystemTime(new Date('2026-12-13T03:58:00Z')); // Dec 12, 23:58 in Halifax
    open(THIS_MONTH());
    const region = await card();
    expect(days(region)).toHaveLength(12);
    act(() => {
      vi.advanceTimersByTime(2 * 60 * 1000);
    });
    await waitFor(() => {
      expect(days(region)).toHaveLength(13);
    });
  });

  it('starts the new period at midnight', async () => {
    vi.setSystemTime(new Date('2026-12-01T03:58:00Z')); // Nov 30, 23:58 in Halifax
    open(entrySeed([spent('nov', 7000, '2026-11-20'), spent('dec', 3000, '2026-12-01')]));
    const region = await card();
    expect(days(region)).toHaveLength(30);
    act(() => {
      vi.advanceTimersByTime(2 * 60 * 1000);
    });
    await waitFor(async () => {
      expect(days(await card())).toHaveLength(1);
    });
    const table = within(await card()).getByRole('table', { name: 'Spending trajectory' });
    expect(cellsOf(within(table).getAllByRole('row')[1])).toEqual(['1', '$30.00 CAD']);
  });
});
