import { categorySeed, entrySeed, testCategory, testEntry } from '@/db/testing';
import { budgetStatement, testBudget } from '@/db/testing/budget-fixture';
import type { BudgetId, CategoryId, CivilDate, EntryId, MinorUnits } from '@/domain';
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

const spent = (id: string, title: string, categoryId: string, subcategoryId: string | null) =>
  testEntry({
    id: id as EntryId,
    title,
    categoryId: categoryId as CategoryId,
    subcategoryId: subcategoryId as CategoryId | null,
    occurredOn: '2026-12-05' as CivilDate,
    amount: 1000 as MinorUnits,
  });

describe('A picked breakdown row that disappears (story 99)', () => {
  it('clears the filter when a toggle hides the Subcategory row', async () => {
    const click = userEvent.setup({ advanceTimers: vi.advanceTimersByTime });
    renderApp({
      path: '/plan/budgets/food',
      seed: [
        ...ONBOARDED,
        budgetStatement(
          testBudget({
            id: 'food' as BudgetId,
            name: 'Food',
            startDate: '2026-12-01' as CivilDate,
          }),
        ),
        ...categorySeed([
          testCategory({
            id: 'cat-produce' as CategoryId,
            name: 'Produce',
            parentId: 'cat-groceries' as CategoryId,
            sortOrder: 20,
          }),
        ]),
        ...entrySeed([
          spent('e1', 'Apples', 'cat-groceries', 'cat-produce'),
          spent('e2', 'Pizza night', 'cat-dining-out', null),
        ]),
      ],
    });
    const region = await screen.findByRole('region', { name: 'Category breakdown' });
    await click.click(within(region).getByRole('button', { name: 'Show subcategories' }));
    const row = await within(region).findByRole('button', { name: /Produce/ });
    await click.click(row);
    const list = () => screen.getByRole('region', { name: 'Entries' });
    await waitFor(() => {
      expect(within(list()).queryByText('Pizza night')).not.toBeInTheDocument();
    });
    await click.click(within(region).getByRole('button', { name: 'Group by category' }));
    expect(await within(list()).findByText('Pizza night')).toBeVisible();
    expect(within(region).queryByRole('button', { name: /Clear filter/ })).not.toBeInTheDocument();
  });
});
