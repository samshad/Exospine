import { budgetStatement, testBudget } from '@/db/testing/budget-fixture';
import type { BudgetId, CivilDate } from '@/domain';
import { mockMediaWidth } from '@/test/mock-media-width';
import { screen, waitFor, within } from '@testing-library/react';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';

import { ONBOARDED } from './helpers/render-app';
import { endSummaryDay, openSummary, startSummaryDay } from './helpers/summary-screen';

vi.mock('@/shared/lib/device-clock', async () =>
  (await import('@/test/mock-device-clock')).deviceClockMock(),
);

beforeEach(() => {
  startSummaryDay();
});
afterEach(() => {
  endSummaryDay();
});

const SEED = [
  ...ONBOARDED,
  budgetStatement(
    testBudget({ id: 'food' as BudgetId, name: 'Food', startDate: '2026-10-01' as CivilDate }),
  ),
];
const WATCH = {
  path: '/plan/budgets/food/history',
  opener: 'Watch categories',
  title: 'Watch categories',
  first: 'Close',
};
const MORE = {
  path: '/entries/new',
  opener: 'More',
  title: 'Category',
  first: 'Close category picker',
};
const FILTERS = {
  path: '/reports/custom',
  opener: 'Filters',
  title: 'Report Filters',
  first: 'Previous period',
};

it.each([
  { width: 360, ...WATCH },
  { width: 1280, ...WATCH },
  { width: 360, ...MORE },
  { width: 1280, ...MORE },
  { width: 360, ...FILTERS },
])(
  'one Escape closes "$title" at $width px, and Tab goes to its first control',
  async ({ width, path, opener, title, first }) => {
    mockMediaWidth(width);
    const { user } = openSummary(path, SEED);
    const button = await screen.findByRole('button', { name: opener });

    await user.click(button);
    await screen.findByRole('dialog', { name: title });
    await user.keyboard('{Escape}');
    await waitFor(() => {
      expect(screen.queryByRole('dialog', { name: title })).not.toBeInTheDocument();
    });
    await waitFor(() => {
      expect(button).toHaveFocus();
    });

    await user.click(button);
    const dialog = await screen.findByRole('dialog', { name: title });
    expect(dialog).toHaveFocus();
    await user.tab();
    expect(within(dialog).getByRole('button', { name: first })).toHaveFocus();
  },
);
