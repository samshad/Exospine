import { entrySeed, testEntry } from '@/db/testing';
import { budgetStatement, testBudget } from '@/db/testing/budget-fixture';
import type { Budget, BudgetId, CivilDate, EntryId, MinorUnits } from '@/domain';
import { act, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { ONBOARDED, renderApp } from './helpers/render-app';

vi.mock('@/shared/lib/device-clock', async () =>
  (await import('@/test/mock-device-clock')).deviceClockMock(),
);

beforeEach(() => {
  vi.useFakeTimers({ shouldAdvanceTime: true });
  vi.setSystemTime(new Date('2026-12-12T15:00:00Z'));
});
afterEach(() => {
  vi.useRealTimers();
  vi.restoreAllMocks();
});

const FOOD: Partial<Budget> = {
  id: 'food' as BudgetId,
  name: 'Food',
  startDate: '2026-10-01' as CivilDate,
};
const SPENT = (id: string, cents: number, on: string) =>
  testEntry({ id: id as EntryId, occurredOn: on as CivilDate, amount: cents as MinorUnits });

function open(budget: Partial<Budget> = FOOD) {
  return renderApp({
    path: '/plan/budgets/food/history',
    seed: [
      ...ONBOARDED,
      budgetStatement(testBudget(budget)),
      ...entrySeed([SPENT('dec', 12000, '2026-12-03'), SPENT('nov', 70000, '2026-11-10')]),
    ],
  });
}

const point = async (name: RegExp) => {
  const chart = await screen.findByRole('group', { name: 'Period trend' });
  return within(chart).getByRole('button', { name });
};

describe('Period trend (stories 101, 104, 108)', () => {
  it('draws the periods oldest to newest with the limit and a table (stories 101, 108)', async () => {
    open();
    const chart = await screen.findByRole('group', { name: 'Period trend' });
    const line = within(chart).getByTestId('reference-line').querySelector('line');
    expect(line).toHaveAttribute('stroke-dasharray');
    const key = within(chart.parentElement ?? chart).getAllByRole('listitem');
    expect(key[0]).toHaveTextContent(/^Budget limit$/);
    expect(key[0]).toBeVisible();
    const buttons = within(chart).getAllByRole('button');
    expect(buttons.map((b) => b.getAttribute('aria-label'))).toEqual([
      'Oct 1, 2026 \u2013 Oct 31, 2026, $0.00 CAD',
      'Nov 1, 2026 \u2013 Nov 30, 2026, $700.00 CAD',
      'Dec 1, 2026 \u2013 Dec 31, 2026, $120.00 CAD',
    ]);
    const table = screen.getByRole('table', { name: 'Period trend' });
    expect(within(table).getByRole('columnheader', { name: 'Period' })).toBeVisible();
    expect(within(table).getByRole('columnheader', { name: 'Spent' })).toBeVisible();
  });

  it('reads out the current period by default and the hovered period (D3)', async () => {
    const user = userEvent.setup({ advanceTimers: vi.advanceTimersByTime });
    open();
    const nov = await point(/Nov 1, 2026/);
    expect(screen.getByText('Dec 1, 2026 – Dec 31, 2026 · Spent $120.00 CAD')).toHaveAttribute(
      'aria-hidden',
      'true',
    );
    await user.hover(nov);
    expect(screen.getByText('Nov 1, 2026 – Nov 30, 2026 · Spent $700.00 CAD')).toBeInTheDocument();
    await user.unhover(nov);
    expect(screen.getByText('Dec 1, 2026 – Dec 31, 2026 · Spent $120.00 CAD')).toBeInTheDocument();
  });

  it('saves the Line or Bar choice (§10 items 6, 9)', async () => {
    const user = userEvent.setup({ advanceTimers: vi.advanceTimersByTime });
    const view = open();
    const group = await screen.findByRole('radiogroup', { name: 'Chart type' });
    expect(within(group).getByRole('radio', { name: 'Line' })).toBeChecked();
    await user.click(within(group).getByRole('radio', { name: 'Bar' }));
    await vi.waitFor(() => {
      expect(within(group).getByRole('radio', { name: 'Bar' })).toBeChecked();
    });
    expect(document.querySelectorAll('rect[fill="var(--destructive)"]')).toHaveLength(1);

    await act(async () => {
      await view.router.navigate('/plan/budgets');
    });
    expect(screen.queryByRole('heading', { name: 'History' })).not.toBeInTheDocument();
    await act(async () => {
      await view.router.navigate('/plan/budgets/food/history');
    });
    const again = await screen.findByRole('radiogroup', { name: 'Chart type' });
    expect(await within(again).findByRole('radio', { name: 'Bar', checked: true })).toBeVisible();
  });

  it('scrolls to and highlights the card of a chosen point (story 104)', async () => {
    const user = userEvent.setup({ advanceTimers: vi.advanceTimersByTime });
    const scroll = vi.spyOn(Element.prototype, 'scrollIntoView');
    open();
    await user.click(await point(/Nov 1, 2026/));
    const nov = (await screen.findAllByRole('link', { name: /Nov 1, 2026/ }))[0];
    await vi.waitFor(() => {
      expect(screen.getByRole('link', { name: /Nov 1, 2026.*Spent/s })).toHaveAttribute(
        'aria-current',
        'true',
      );
    });
    expect(nov).toBeDefined();
    expect(scroll).toHaveBeenCalled();
    expect(scroll.mock.contexts.at(-1)).toBe(document.getElementById('history-card-1'));
    expect(screen.getByRole('link', { name: /Dec 1, 2026.*Spent/s })).not.toHaveAttribute(
      'aria-current',
    );
    // The Chart type control sits in the same sticky card but never scrolls to a card.
    scroll.mockClear();
    await user.tab({ shift: true });
    expect(screen.getByRole('radio', { name: 'Line' })).toHaveFocus();
    expect(scroll).not.toHaveBeenCalled();
  });

  it('moves the current period at midnight (§3)', async () => {
    vi.setSystemTime(new Date('2026-12-01T03:58:00Z'));
    open();
    expect(await point(/Nov 1, 2026/)).toBeVisible();
    expect(screen.queryByRole('button', { name: /Dec 1, 2026/ })).not.toBeInTheDocument();
    act(() => {
      vi.advanceTimersByTime(2 * 60 * 1000);
    });
    expect(await point(/Dec 1, 2026/)).toBeVisible();
  });
});
