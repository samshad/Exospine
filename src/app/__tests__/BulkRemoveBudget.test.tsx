import {
  accountStatement,
  categorySeed,
  entrySeed,
  testAccount,
  testCategory,
  testEntry,
} from '@/db/testing';
import { budgetStatement, testBudget } from '@/db/testing/budget-fixture';
import type { StartupResult, Statement } from '@/db';
import * as db from '@/db';
import { EXCLUDED_BUDGETS_MAX } from '@/domain';
import type { AccountId, BudgetId, CategoryId, CivilDate, EntryId } from '@/domain';
import { act, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { useBookScopeStore } from '../state/book-scope-store';
import { memoryStart, ONBOARDED, renderApp } from './helpers/render-app';

vi.mock('@/shared/lib/device-clock', async () =>
  (await import('@/test/mock-device-clock')).deviceClockMock(),
);
vi.mock('@/db', async (importOriginal) => {
  const actual = await importOriginal<typeof db>();
  return { ...actual, useBulkRemoveBudget: vi.fn(actual.useBulkRemoveBudget) };
});

const day = (value: string) => value as CivilDate;
const eid = (value: string) => value as EntryId;
const food = 'cat-food' as CategoryId;
const MEALS = testBudget({
  id: 'bud-food' as BudgetId,
  name: 'Meals',
  startDate: day('2026-12-01'),
  includedCategoryIds: [food],
});
const TRIP = testBudget({ id: 'bud-trip' as BudgetId, name: 'Trip', startDate: day('2026-12-01') });
const entry = (id: string, title: string, extra = {}) =>
  testEntry({
    id: eid(id),
    title,
    categoryId: food,
    accountId: 'chq' as AccountId,
    occurredOn: day('2026-12-05'),
    ...extra,
  });
const full = Array.from({ length: EXCLUDED_BUDGETS_MAX }, (_, i) => `x${String(i)}`);

const ledger = (): Statement[] => [
  ...ONBOARDED,
  accountStatement(testAccount({ id: 'chq' as AccountId, name: 'Chequing' })),
  ...categorySeed([testCategory({ id: food, name: 'Food' })]),
  budgetStatement(MEALS),
  budgetStatement(TRIP),
  ...entrySeed([
    entry('a', 'Groceries run'),
    entry('b', 'Takeout', { excludedBudgetIds: full }),
    entry('c', 'Trip taxi', { manualBudgetId: 'bud-trip' }),
  ]),
];

beforeEach(() => {
  vi.useFakeTimers({ shouldAdvanceTime: true });
  vi.setSystemTime(new Date('2026-12-12T15:00:00Z'));
  window.sessionStorage.clear();
});
afterEach(() => {
  vi.useRealTimers();
  vi.mocked(db.useBulkRemoveBudget).mockClear();
  act(() => {
    useBookScopeStore.setState({ scope: { kind: 'all' } });
  });
});

function open(path: string) {
  const opened: Extract<StartupResult, { kind: 'ready' }>['database'][] = [];
  const base = memoryStart(ledger());
  const start = async () => {
    const result = await base();
    if (result.kind === 'ready') opened.push(result.database);
    return result;
  };
  renderApp({ path, start });
  const user = userEvent.setup({ advanceTimers: vi.advanceTimersByTime });
  const tick = (title: string) => screen.findByRole('checkbox', { name: `Select ${title}` });
  const excluded = async (id: string) =>
    (
      await opened[0]?.client.query<{ excluded_budget_ids: string }>(
        `SELECT excluded_budget_ids FROM entries WHERE id = '${id}'`,
      )
    )?.[0]?.excluded_budget_ids;
  return { user, tick, excluded, opened };
}
const REMOVE = { name: 'Remove from this budget' };

describe('Remove from this budget (story 94)', () => {
  it('removes, toasts with skip lines, and Undo restores', async () => {
    const { user, tick, excluded } = open('/entries?budget=bud-food');
    await user.click(await tick('Groceries run'));
    await user.click(await tick('Takeout'));
    await user.click(await screen.findByRole('button', REMOVE));
    expect(
      await screen.findByText(
        'Removed 1 entry from this budget. 1 entry already at 100 Excluded Budgets skipped.',
      ),
    ).toBeVisible();
    expect(await excluded('a')).toContain('bud-food');
    await waitFor(() => {
      expect(screen.queryByText(/ selected/)).toBeNull();
    });
    await user.click(screen.getByRole('button', { name: 'Undo' }));
    await waitFor(async () => {
      expect(await excluded('a')).not.toContain('bud-food');
    });
  });

  it('is offered with exactly one Budget', async () => {
    const one = open('/entries?budget=bud-food');
    await one.user.click(await one.tick('Groceries run'));
    expect(await screen.findByRole('button', REMOVE)).toBeVisible();
  });

  it('is not offered with no Budget filter', async () => {
    const { user, tick } = open('/entries');
    await user.click(await tick('Groceries run'));
    await screen.findByRole('button', { name: 'Delete' });
    expect(screen.queryByRole('button', REMOVE)).toBeNull();
  });

  it('is not offered with two Budgets', async () => {
    const { user, tick } = open('/entries?budget=bud-food&budget=bud-trip');
    expect(await screen.findByText('Budget: Meals, Trip')).toBeVisible();
    await user.click(await tick('Groceries run'));
    await screen.findByRole('button', { name: 'Delete' });
    expect(screen.queryByRole('button', REMOVE)).toBeNull();
  });

  it('is not offered when No budget is on', async () => {
    const { user, tick } = open('/entries?budget=bud-food&nobudget=1');
    expect(await screen.findByText('Budget: Meals, No budget')).toBeVisible();
    await user.click(await tick('Groceries run'));
    await screen.findByRole('button', { name: 'Delete' });
    expect(screen.queryByRole('button', REMOVE)).toBeNull();
  });

  it('shows the failure text and keeps the selection when the write is refused (ADR 0024)', async () => {
    vi.mocked(db.useBulkRemoveBudget).mockImplementation(
      () =>
        ({
          mutateAsync: () => Promise.reject(new Error('refused')),
          isPending: false,
        }) as unknown as ReturnType<typeof db.useBulkRemoveBudget>,
    );
    const { user, tick } = open('/entries?budget=bud-food');
    await user.click(await tick('Groceries run'));
    await user.click(await screen.findByRole('button', REMOVE));
    expect(
      await screen.findByText("Couldn't remove the entries from this budget. Nothing was changed."),
    ).toBeVisible();
    expect(screen.getByText(/^1 selected/)).toBeVisible();
  });
});
