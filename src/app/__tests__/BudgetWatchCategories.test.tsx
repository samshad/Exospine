import { entrySeed, testEntry } from '@/db/testing';
import { budgetStatement, testBudget } from '@/db/testing/budget-fixture';
import type { Budget, BudgetId, CategoryId, CivilDate, EntryId, MinorUnits } from '@/domain';
import { screen, waitFor, within } from '@testing-library/react';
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
  vi.unstubAllGlobals();
});

function setWide(wide: boolean) {
  vi.stubGlobal('matchMedia', (query: string) => ({
    matches: wide,
    media: query,
    addEventListener: () => undefined,
    removeEventListener: () => undefined,
  }));
}

const FOOD: Partial<Budget> = {
  id: 'food' as BudgetId,
  name: 'Food',
  startDate: '2026-10-01' as CivilDate,
};
const spent = (id: string, cents: number, categoryId: string, on: string) =>
  testEntry({
    id: id as EntryId,
    categoryId: categoryId as CategoryId,
    occurredOn: on as CivilDate,
    amount: cents as MinorUnits,
  });
const ENTRIES = entrySeed([
  spent('g1', 10000, 'cat-groceries', '2026-10-05'),
  spent('g2', 20000, 'cat-groceries', '2026-11-05'),
  spent('g3', 5000, 'cat-groceries', '2026-12-05'),
  spent('d1', 4000, 'cat-dining-out', '2026-11-09'),
]);
const watching = (ids: string) => ({
  sql: 'INSERT INTO device_preferences (key, value) VALUES (?, ?)',
  params: ['budgetWatched:food', ids],
});

function open(budget: Partial<Budget> = FOOD, extra: ReturnType<typeof watching>[] = []) {
  return renderApp({
    path: '/plan/budgets/food/history',
    seed: [...ONBOARDED, budgetStatement(testBudget(budget)), ...ENTRIES, ...extra],
  });
}

function frameOf(chart: HTMLElement): HTMLElement {
  const frame = chart.parentElement;
  if (frame === null) throw new Error('chart has no frame');
  return frame;
}
const trend = () => screen.findByRole('group', { name: 'Period trend' });
const watchButton = (name: string | RegExp = 'Watch categories') =>
  screen.findByRole('button', { name });

describe('Watch categories (stories 105, 106)', () => {
  it('has no legend until a Category is watched', async () => {
    open();
    const chart = await trend();
    expect(within(frameOf(chart)).queryByText('Spent')).not.toBeInTheDocument();
    await watchButton();
  });

  it('picks Categories in a dialog, searches, clears and saves on Done per Budget', async () => {
    setWide(true);
    const user = userEvent.setup({ advanceTimers: vi.advanceTimersByTime });
    open();
    await user.click(await watchButton());
    const dialog = await screen.findByRole('dialog', { name: 'Watch categories' });
    await user.type(within(dialog).getByRole('searchbox', { name: 'Search categories' }), 'DINING');
    expect(within(dialog).getAllByRole('checkbox')).toHaveLength(1);
    await user.clear(within(dialog).getByRole('searchbox'));
    await user.type(within(dialog).getByRole('searchbox'), 'zzz');
    expect(within(dialog).getByText('No categories found')).toBeVisible();
    await user.clear(within(dialog).getByRole('searchbox'));
    await user.click(within(dialog).getByRole('checkbox', { name: 'Groceries' }));
    await user.click(within(dialog).getByRole('checkbox', { name: 'Dining Out' }));
    await user.click(within(dialog).getByRole('button', { name: 'Clear' }));
    expect(within(dialog).queryAllByRole('checkbox', { checked: true })).toHaveLength(0);
    await user.click(within(dialog).getByRole('checkbox', { name: 'Groceries' }));
    await user.click(within(dialog).getByRole('checkbox', { name: 'Dining Out' }));
    await user.click(within(dialog).getByRole('button', { name: 'Done' }));
    expect(await watchButton('Watch categories (2)')).toBeVisible();
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
  });

  it('closing the panel discards the choices', async () => {
    setWide(true);
    const user = userEvent.setup({ advanceTimers: vi.advanceTimersByTime });
    open();
    await user.click(await watchButton());
    const dialog = await screen.findByRole('dialog');
    await user.click(within(dialog).getByRole('checkbox', { name: 'Groceries' }));
    await user.click(within(dialog).getByRole('button', { name: 'Close' }));
    await waitFor(() => {
      expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    });
    expect(await watchButton()).toBeVisible();
  });

  it('opens as a bottom sheet below 928 px', async () => {
    setWide(false);
    const user = userEvent.setup({ advanceTimers: vi.advanceTimersByTime });
    open();
    await user.click(await watchButton());
    const sheet = await screen.findByRole('dialog', { name: 'Watch categories' });
    expect(sheet).toHaveAttribute('data-slot', 'sheet-content');
  });

  it('adds a labelled series and a card with the average of the finished periods', async () => {
    const user = userEvent.setup({ advanceTimers: vi.advanceTimersByTime });
    open(FOOD, [watching('cat-groceries,cat-dining-out')]);
    const chart = await trend();
    await within(frameOf(chart)).findByText('Groceries');
    expect(within(frameOf(chart)).getByText('Dining Out')).toBeVisible();
    const table = screen.getByRole('table', { name: 'Period trend' });
    expect(
      within(table)
        .getAllByRole('columnheader')
        .map((cell) => cell.textContent),
    ).toEqual(['Period', 'Spent', 'Groceries', 'Dining Out']);
    const card = await screen.findByRole('button', { name: 'Watched categories' });
    const list = screen.getByRole('list', { name: 'Watched categories' });
    expect(card).not.toContainElement(list);
    const rows = within(list).getAllByRole('listitem');
    // Oct and Nov are finished; December is not counted.
    expect(rows[0]).toHaveTextContent('Groceriesavg spent $150.00 CAD');
    expect(rows[1]).toHaveTextContent('Dining Outavg spent $20.00 CAD');
    await user.click(card);
    expect(await screen.findByRole('dialog', { name: 'Watch categories' })).toBeVisible();
  });

  it('says avg earned for an Income Budget and a dash with no finished period', async () => {
    open({ ...FOOD, side: 'income', startDate: '2026-12-01' as CivilDate }, [
      watching('cat-salary'),
    ]);
    expect(await screen.findByText('avg earned \u2013')).toBeVisible();
  });

  it('drops a deleted or out-of-scope id quietly', async () => {
    open(FOOD, [watching('cat-groceries,cat-gone,cat-salary')]);
    expect(await watchButton('Watch categories (1)')).toBeVisible();
    await screen.findByRole('button', { name: 'Watched categories' });
    expect(
      within(screen.getByRole('list', { name: 'Watched categories' })).getAllByRole('listitem'),
    ).toHaveLength(1);
  });
});
