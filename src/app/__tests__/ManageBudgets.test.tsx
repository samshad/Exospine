import { entrySeed, testEntry } from '@/db/testing';
import { budgetStatement, testBudget } from '@/db/testing/budget-fixture';
import type { Budget, BudgetId, CategoryId, CivilDate, EntryId, MinorUnits } from '@/domain';
import { act, screen, waitFor, within } from '@testing-library/react';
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
const bid = (text: string) => text as BudgetId;
const cat = (text: string) => text as CategoryId;
const budgetSeed = (list: Partial<Budget>[]) => list.map((o) => budgetStatement(testBudget(o)));
const FOOD = { id: bid('food'), name: 'Food', startDate: date('2026-12-01'), sortOrder: 1 };
const FUN = { id: bid('fun'), name: 'Fun', startDate: date('2026-12-01'), sortOrder: 2 };
const OLD = { id: bid('old'), name: 'Old trip', isArchived: true, sortOrder: 3 };
const SPENT_PREF = {
  sql: "INSERT INTO device_preferences (key, value) VALUES ('budgetTotalDisplay', 'spent')",
  params: [],
};

function open(list: Partial<Budget>[], extra: ReturnType<typeof entrySeed> = [], from?: string) {
  const view = renderApp({
    path: '/plan/budgets',
    ...(from === undefined ? {} : { from }),
    seed: [...ONBOARDED, ...budgetSeed(list), ...extra],
  });
  return { ...view, user: userEvent.setup({ advanceTimers: vi.advanceTimersByTime }) };
}

function rowOf(name: string): HTMLElement {
  const row = screen.getByRole('link', { name }).closest('li');
  if (row === null) throw new Error(`no row for ${name}`);
  return row;
}

describe('Manage budgets (stories 8 to 13, 30)', () => {
  it('shows the header, the sections and the New budget link (spec 03 2.5.2)', async () => {
    open([FOOD, OLD]);
    expect(await screen.findByRole('heading', { name: 'Manage budgets' })).toBeVisible();
    expect(within(screen.getByRole('main')).getByText('Plan')).toBeVisible();
    expect(screen.getByText('Search, reorder, archive, or remove your budgets.')).toBeVisible();
    expect(screen.getByRole('link', { name: 'New budget' })).toHaveAttribute(
      'href',
      '/plan/budgets/new',
    );
    expect(screen.getByText('Active budgets')).toBeVisible();
    expect(screen.getByText('Drag to reorder')).toBeVisible();
    expect(screen.getByRole('button', { name: 'Archived budgets' })).toBeVisible();
    expect(screen.getByRole('radiogroup', { name: 'Budget total display' })).toBeVisible();
  });

  it('shows an active row with name, scope text, status, meter and the icon buttons (stories 11, 30)', async () => {
    open(
      [FOOD, { ...FUN, kind: 'manual' }],
      entrySeed([testEntry({ id: 'e1' as EntryId, occurredOn: date('2026-12-05') })]),
    );
    const food = await screen.findByRole('link', { name: 'Food' });
    expect(food).toHaveAttribute('href', '/plan/budgets/food');
    const row = rowOf('Food');
    expect(within(row).getByText('All categories')).toBeVisible();
    expect(await within(row).findByText('On track')).toBeVisible();
    expect(within(row).getByRole('progressbar', { name: 'Food' })).toBeVisible();
    expect(within(row).getByRole('link', { name: 'Edit budget' })).toHaveAttribute(
      'href',
      '/plan/budgets/food/edit',
    );
    expect(within(row).getByRole('button', { name: 'Archive budget' })).toBeVisible();
    expect(within(row).getByRole('button', { name: 'Delete budget' })).toBeVisible();
    expect(within(row).getByRole('button', { name: 'Reorder Food' })).toBeVisible();
    expect(within(rowOf('Fun')).getByText('Manual budget')).toBeVisible();
  });

  it('says how many categories an Automatic Budget counts (story 11)', async () => {
    open([
      { ...FOOD, includedCategoryIds: [cat('c1'), cat('c2')] },
      { ...FUN, includedCategoryIds: [cat('c1')] },
    ]);
    await screen.findByRole('link', { name: 'Food' });
    expect(within(rowOf('Food')).getByText('2 categories')).toBeVisible();
    expect(within(rowOf('Fun')).getByText('1 category')).toBeVisible();
  });

  it('says "All except" with the count for a Budget that leaves Categories out (#700)', async () => {
    open([{ ...FOOD, excludedCategoryIds: [cat('rent')] }]);
    await screen.findByRole('link', { name: 'Food' });
    expect(within(rowOf('Food')).getByText('All except 1 category')).toBeVisible();
    expect(within(rowOf('Food')).queryByText('All categories')).toBeNull();
  });

  it('lists archived rows with Edit, Restore and Delete, under a collapsed heading (story 12)', async () => {
    const { user } = open([FOOD, OLD]);
    const heading = await screen.findByRole('button', { name: 'Archived budgets' });
    expect(screen.queryByText('Old trip')).toBeNull();
    await user.click(heading);
    const row = rowOf('Old trip');
    expect(within(row).getByRole('link', { name: 'Edit' })).toHaveAttribute(
      'href',
      '/plan/budgets/old/edit',
    );
    expect(within(row).getByRole('button', { name: 'Restore' })).toBeVisible();
    expect(within(row).getByRole('button', { name: 'Delete budget' })).toBeVisible();
    expect(within(row).queryByRole('button', { name: 'Archive budget' })).toBeNull();
  });

  it('shows the empty state with a New budget link when there are no Budgets (story 7)', async () => {
    open([]);
    expect(await screen.findByText('No budgets yet')).toBeVisible();
    expect(
      screen.getByText('Create a budget to track spending or income over time.'),
    ).toBeVisible();
    expect(screen.getAllByRole('link', { name: 'New budget' })).not.toHaveLength(0);
    expect(screen.queryByText('Active budgets')).toBeNull();
  });

  it('shows an overspent Budget as a red positive "over" amount, as Plan does (S7)', async () => {
    open(
      [FOOD],
      entrySeed([
        testEntry({
          id: 'e1' as EntryId,
          occurredOn: date('2026-12-05'),
          amount: 65000 as MinorUnits,
        }),
      ]),
    );
    await screen.findByRole('link', { name: 'Food' });
    const line = await within(rowOf('Food')).findByText(/over/);
    expect(line).toHaveTextContent('$50.00 CAD over $600.00 CAD');
    expect(within(rowOf('Food')).getByText('$50.00 CAD')).toHaveClass('text-destructive');
  });

  it('switches Remaining and Spent, saved on this device (story 13)', async () => {
    const { user } = open(
      [FOOD],
      entrySeed([
        testEntry({
          id: 'e1' as EntryId,
          occurredOn: date('2026-12-05'),
          amount: 12000 as MinorUnits,
        }),
      ]),
    );
    const row = await screen.findByRole('link', { name: 'Food' });
    expect(await within(rowOf('Food')).findByText(/left of/)).toHaveTextContent(
      '$480.00 CAD left of $600.00 CAD',
    );
    expect(row).toBeVisible();
    await user.click(screen.getByRole('radio', { name: 'Spent' }));
    expect(await within(rowOf('Food')).findByText(/spent of/)).toHaveTextContent(
      '$120.00 CAD spent of $600.00 CAD',
    );
    expect(screen.getByRole('radio', { name: 'Spent' })).toBeChecked();
  });

  it('starts on Spent when the shared preference says so (story 13)', async () => {
    renderApp({
      path: '/plan/budgets',
      seed: [...ONBOARDED, ...budgetSeed([FOOD]), SPENT_PREF],
    });
    expect(await screen.findByRole('radio', { name: 'Spent' })).toBeChecked();
  });

  it('finds a budget whatever the accents or case in its name or the search (S2)', async () => {
    const { user } = open([{ ...FOOD, name: 'Café' }, FUN]);
    await screen.findByRole('link', { name: 'Café' });
    const box = screen.getByRole('textbox', { name: 'Search budgets...' });
    await user.type(box, 'CAFE');
    expect(screen.getByRole('link', { name: 'Café' })).toBeVisible();
    expect(screen.queryByRole('link', { name: 'Fun' })).toBeNull();
    await user.clear(box);
    await user.type(box, 'café');
    expect(screen.getByRole('link', { name: 'Café' })).toBeVisible();
  });

  it('filters by name, with Clear search, and says when nothing matches (stories 8, 9)', async () => {
    const { user } = open([FOOD, FUN, OLD]);
    await screen.findByRole('link', { name: 'Food' });
    const box = screen.getByRole('textbox', { name: 'Search budgets...' });
    expect(box).toHaveAttribute('placeholder', 'Search budgets...');
    await user.type(box, 'fu');
    expect(screen.queryByRole('link', { name: 'Food' })).toBeNull();
    expect(screen.getByRole('link', { name: 'Fun' })).toBeVisible();
    await user.clear(box);
    await user.type(box, 'zzz');
    expect(await screen.findByText('No budgets match "zzz"')).toBeVisible();
    expect(screen.getByText('Try a different search term or clear the filter.')).toBeVisible();
    expect(screen.queryByText('Active budgets')).toBeNull();
    await user.click(screen.getByText('Clear search'));
    expect(box).toHaveValue('');
    expect(await screen.findByRole('link', { name: 'Food' })).toBeVisible();
    await user.type(box, 'fu');
    await user.click(screen.getByRole('button', { name: 'Clear search' }));
    expect(box).toHaveValue('');
  });

  it('device Back clears the search first, then leaves the page (story 8)', async () => {
    const { user, router } = open([FOOD, FUN], [], '/plan');
    await screen.findByRole('link', { name: 'Food' });
    const box = screen.getByRole('textbox', { name: 'Search budgets...' });
    await user.type(box, 'fu');
    expect(screen.queryByRole('link', { name: 'Food' })).toBeNull();
    await act(() => router.navigate(-1));
    await waitFor(() => {
      expect(box).toHaveValue('');
    });
    expect(router.state.location.pathname).toBe('/plan/budgets');
    expect(await screen.findByRole('link', { name: 'Food' })).toBeVisible();
    await act(() => router.navigate(-1));
    await waitFor(() => {
      expect(router.state.location.pathname).toBe('/plan');
    });
  });
});
