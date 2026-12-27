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
});

const date = (text: string) => text as CivilDate;
const FOOD: Partial<Budget> = {
  id: 'food' as BudgetId,
  name: 'Food',
  startDate: date('2026-11-01'),
};
const spent = (id: string, title: string, categoryId: string | null, on = '2026-12-05') =>
  testEntry({
    id: id as EntryId,
    title,
    categoryId: categoryId as CategoryId | null,
    occurredOn: date(on),
    amount: 1000 as MinorUnits,
  });
const ENTRIES = entrySeed([
  spent('e1', 'Weekly shop', 'cat-groceries'),
  spent('e2', 'Pizza night', 'cat-dining-out'),
  spent('e3', 'Mystery', null),
  spent('e4', 'November shop', 'cat-groceries', '2026-11-05'),
]);
const limitOn = (categoryId: string) => ({
  sql: `INSERT INTO budget_category_limits (budget_id, category_id, limit_amount, limit_share, updated_at)
    VALUES ('food', ?, 5000, NULL, 0)`,
  params: [categoryId],
});

function open(query = '', extra: ReturnType<typeof budgetStatement>[] = []) {
  return renderApp({
    path: `/plan/budgets/food${query}`,
    seed: [...ONBOARDED, budgetStatement(testBudget(FOOD)), ...ENTRIES, ...extra],
  });
}
const card = () => screen.findByRole('region', { name: 'Category breakdown' });
const list = () => screen.getByRole('region', { name: 'Entries' });
const itemOf = (region: HTMLElement, name: string): HTMLElement => {
  const item = within(region)
    .getAllByRole('listitem')
    .find((candidate) => candidate.textContent.startsWith(name));
  if (item === undefined) throw new Error(`no row ${name}`);
  return item;
};
const rowOf = (region: HTMLElement, name: string) =>
  within(itemOf(region, name)).getByRole('button');
const user = () => userEvent.setup({ advanceTimers: vi.advanceTimersByTime });

describe('Breakdown row filters the list (story 99)', () => {
  it('filters the Entries to a tapped row, and tapping it again shows everything', async () => {
    const click = user();
    open();
    const region = await card();
    await screen.findByText('Pizza night');
    const row = rowOf(region, 'Groceries');
    expect(row).toHaveAttribute('aria-pressed', 'false');
    await click.click(row);
    await waitFor(() => {
      expect(within(list()).queryByText('Pizza night')).not.toBeInTheDocument();
    });
    expect(within(list()).getByText('Weekly shop')).toBeVisible();
    expect(row).toHaveAttribute('aria-pressed', 'true');
    await click.click(row);
    expect(await within(list()).findByText('Pizza night')).toBeVisible();
    expect(row).toHaveAttribute('aria-pressed', 'false');
  });

  it('shows a chip "Clear filter · <name>" that clears the filter', async () => {
    const click = user();
    open();
    const region = await card();
    await click.click(rowOf(region, 'Groceries'));
    await click.click(
      within(region).getByRole('button', { name: 'Clear filter \u00b7 Groceries' }),
    );
    expect(await within(list()).findByText('Pizza night')).toBeVisible();
    expect(within(region).queryByRole('button', { name: /Clear filter/ })).not.toBeInTheDocument();
  });

  it('filters to Uncategorised', async () => {
    const click = user();
    open();
    const region = await card();
    await click.click(rowOf(region, 'Uncategorised'));
    expect(
      await within(region).findByRole('button', { name: 'Clear filter \u00b7 Uncategorised' }),
    ).toBeVisible();
    await waitFor(() => {
      expect(within(list()).queryByText('Weekly shop')).not.toBeInTheDocument();
    });
    expect(within(list()).getByText('Mystery')).toBeVisible();
  });

  it('leaves a row with no Entries as plain text, not a button', async () => {
    open('', [limitOn('cat-health')]);
    const region = await card();
    await screen.findByText('Pizza night');
    await user().click(within(region).getByRole('button', { name: /Show 1 empty category/ }));
    await waitFor(() => {
      itemOf(region, 'Health');
    });
    const health = itemOf(region, 'Health');
    expect(health).toHaveTextContent('No entries');
    expect(within(health).queryByRole('button')).not.toBeInTheDocument();
  });

  it('"Show all" clears the filter and stays; then it links to Entries', async () => {
    const click = user();
    open();
    const region = await card();
    expect(await screen.findByRole('link', { name: 'Show all' })).toBeVisible();
    await click.click(rowOf(region, 'Groceries'));
    await click.click(await screen.findByRole('button', { name: 'Show all' }));
    expect(await within(list()).findByText('Pizza night')).toBeVisible();
    expect(screen.getByRole('heading', { name: 'Food' })).toBeVisible();
    expect(screen.getByRole('link', { name: 'Show all' })).toBeVisible();
    expect(screen.queryByRole('button', { name: 'Show all' })).not.toBeInTheDocument();
  });

  it('resets the filter when the period changes', async () => {
    const click = user();
    open('?period=0');
    const region = await card();
    await click.click(rowOf(region, 'Groceries'));
    await screen.findByRole('button', { name: 'Clear filter \u00b7 Groceries' });
    await click.click(screen.getByRole('button', { name: 'Previous period' }));
    expect(await screen.findByText('November shop')).toBeVisible();
    expect(within(await card()).getAllByRole('listitem')).toHaveLength(1);
    expect(screen.queryByRole('button', { name: /Clear filter/ })).not.toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Show all' })).toBeVisible();
  });
});
