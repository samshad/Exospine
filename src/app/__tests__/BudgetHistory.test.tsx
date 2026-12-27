import type * as BudgetsDb from '@/db/budgets';
import { bookSeed, entrySeed, testBook, testEntry } from '@/db/testing';
import { budgetStatement, testBudget } from '@/db/testing/budget-fixture';
import type { BookId, Budget, BudgetId, CivilDate, EntryId, MinorUnits } from '@/domain';
import { act, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { ONBOARDED, renderApp } from './helpers/render-app';

const dayRead = vi.hoisted(() => ({ fail: false }));

vi.mock('@/shared/lib/device-clock', async () =>
  (await import('@/test/mock-device-clock')).deviceClockMock(),
);
vi.mock('@/db/budgets', async (importOriginal) => {
  const actual = await importOriginal<typeof BudgetsDb>();
  return {
    ...actual,
    useBudgetDayTotals: (...args: Parameters<typeof actual.useBudgetDayTotals>) => {
      const queries = actual.useBudgetDayTotals(...args);
      return dayRead.fail
        ? queries.map((query) => ({ ...query, isError: true, isSuccess: false, data: undefined }))
        : queries;
    },
  };
});

beforeEach(() => {
  dayRead.fail = false;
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

const date = (text: string) => text as CivilDate;
const FOOD: Partial<Budget> = {
  id: 'food' as BudgetId,
  name: 'Food',
  startDate: date('2026-11-01'),
};
const SPENT = (id: string, cents: number, on: string) =>
  testEntry({ id: id as EntryId, occurredOn: date(on), amount: cents as MinorUnits });

function open(budget: Partial<Budget>, entries: ReturnType<typeof entrySeed> = []) {
  return renderApp({
    path: `/plan/budgets/${budget.id ?? 'food'}/history`,
    seed: [...ONBOARDED, budgetStatement(testBudget(budget)), ...entries],
  });
}

/** The period cards: the list items whose link opens a period of the Budget. */
const cards = async () => {
  const links = await screen.findAllByRole('link', { name: /\u2013/ });
  return links.flatMap((link) => {
    const item = link.closest('li');
    return item !== null && link.getAttribute('href')?.includes('?period=') === true ? [item] : [];
  });
};

/** The card at `index` (newest first), as a scope for queries. */
async function cardAt(index: number) {
  const item = (await cards())[index];
  if (item === undefined) throw new Error(`no card at ${String(index)}`);
  return within(item);
}

describe('Budget History (stories 102, 103, 107)', () => {
  it('lists the current and earlier periods, each linking to that period (story 102)', async () => {
    open(FOOD, entrySeed([SPENT('dec', 12000, '2026-12-03'), SPENT('nov', 70000, '2026-11-10')]));
    expect(await screen.findByRole('heading', { name: 'History' })).toBeVisible();
    expect(screen.getByText('Expense budget')).toBeVisible();
    const dec = await cardAt(0);
    expect(dec.getByRole('link')).toHaveAttribute('href', '/plan/budgets/food?period=0');
    expect(dec.getByText('Dec 1, 2026 \u2013 Dec 31, 2026')).toBeVisible();
    expect(dec.getByText('Current period')).toBeVisible();
    expect(dec.getByText('Spent')).toBeVisible();
    expect(dec.getByText('Remaining')).toBeVisible();
    expect(dec.getByText(/\$120\.00/)).toBeVisible();
    expect(dec.getByText(/\$480\.00/)).toBeVisible();
    expect(dec.getByText('On track')).toHaveAttribute('data-variant', 'secondary');
    expect(dec.getByRole('progressbar', { name: 'Dec 1, 2026 \u2013 Dec 31, 2026' })).toBeVisible();
    const nov = await cardAt(1);
    expect(nov.getByRole('link')).toHaveAttribute('href', '/plan/budgets/food?period=1');
    expect(nov.queryByText('Current period')).not.toBeInTheDocument();
    expect(nov.getByText('Overspent')).toBeVisible();
    expect(nov.getByText(/\$100\.00/)).toBeVisible();
    expect(nov.getByText('Over')).toHaveAttribute('data-variant', 'destructive');
  });

  it('says there are no past periods yet when only the current one exists (story 103)', async () => {
    open({ ...FOOD, startDate: date('2026-12-01') });
    expect(
      await screen.findByText('No past periods yet. Check back after this one ends.'),
    ).toBeVisible();
    expect(await cards()).toHaveLength(1);
    expect(screen.queryByRole('button', { name: 'Load more periods' })).not.toBeInTheDocument();
  });

  it('does not say it with a past period listed', async () => {
    open(FOOD);
    expect(await cards()).toHaveLength(2);
    expect(screen.queryByText(/No past periods yet/)).not.toBeInTheDocument();
  });

  it('lists 12 periods, then Load more adds 3 narrow (story 102, §10 item 1)', async () => {
    setWide(false);
    const user = userEvent.setup({ advanceTimers: vi.advanceTimersByTime });
    open({ ...FOOD, startDate: date('2025-01-01') });
    expect(await cards()).toHaveLength(12);
    await user.click(screen.getByRole('button', { name: 'Load more periods' }));
    await vi.waitFor(async () => {
      expect(await cards()).toHaveLength(15);
    });
  });

  it('drops Load more once the first period is listed', async () => {
    setWide(true);
    const user = userEvent.setup({ advanceTimers: vi.advanceTimersByTime });
    open({ ...FOOD, startDate: date('2025-12-01') });
    expect(await cards()).toHaveLength(12);
    await user.click(screen.getByRole('button', { name: 'Load more periods' }));
    await vi.waitFor(async () => {
      expect(await cards()).toHaveLength(13);
    });
    expect(screen.queryByRole('button', { name: 'Load more periods' })).not.toBeInTheDocument();
  });

  it('adds 5 wide while earlier periods remain', async () => {
    setWide(true);
    const user = userEvent.setup({ advanceTimers: vi.advanceTimersByTime });
    open({ ...FOOD, startDate: date('2025-01-01') });
    expect(await cards()).toHaveLength(12);
    await user.click(screen.getByRole('button', { name: 'Load more periods' }));
    await vi.waitFor(async () => {
      expect(await cards()).toHaveLength(17);
    });
  });

  it('tags no card current for a Budget that ended, and keeps the empty text away', async () => {
    open({ ...FOOD, endDate: date('2026-11-30') });
    expect(await cards()).toHaveLength(1);
    expect(screen.queryByText('Current period')).not.toBeInTheDocument();
    expect(screen.queryByText(/No past periods yet/)).not.toBeInTheDocument();
  });

  it('has Edit linking to the editor and the Archived badge (story 48 header)', async () => {
    open({ ...FOOD, isArchived: true });
    expect(await screen.findByText('Archived')).toBeVisible();
    expect(screen.getByRole('link', { name: 'Edit' })).toHaveAttribute(
      'href',
      '/plan/budgets/food/edit',
    );
  });

  it('opens from the detail History button', async () => {
    const user = userEvent.setup({ advanceTimers: vi.advanceTimersByTime });
    renderApp({
      path: '/plan/budgets/food',
      seed: [...ONBOARDED, budgetStatement(testBudget(FOOD))],
    });
    await user.click(await screen.findByRole('link', { name: 'History' }));
    expect(await screen.findByRole('heading', { name: 'History' })).toBeVisible();
  });

  it('redirects a one-time or ongoing Budget to its detail (§10 item 2)', async () => {
    const { router } = open({ ...FOOD, periodUnit: 'custom', periodLength: 1, endDate: null });
    expect(await screen.findByRole('heading', { name: 'Food' })).toBeVisible();
    expect(router.state.location.pathname).toBe('/plan/budgets/food');
    expect(router.state.historyAction).toBe('REPLACE');
  });

  it('says a missing Budget no longer exists and links back to Plan', async () => {
    renderApp({ path: '/plan/budgets/missing/history', seed: [...ONBOARDED] });
    expect(await screen.findByText('This budget no longer exists.')).toBeVisible();
    expect(screen.getByRole('link', { name: 'Back to Plan' })).toBeVisible();
  });

  it('moves the current tag to the next period at midnight (§3)', async () => {
    vi.setSystemTime(new Date('2026-12-01T03:58:00Z')); // Nov 30, 23:58 in Halifax
    open({ ...FOOD, startDate: date('2026-11-01') });
    const first = await cardAt(0);
    expect(first.getByText('Nov 1, 2026 \u2013 Nov 30, 2026')).toBeVisible();
    act(() => {
      vi.advanceTimersByTime(2 * 60 * 1000);
    });
    await vi.waitFor(async () => {
      const top = await cardAt(0);
      expect(top.getByText('Dec 1, 2026 \u2013 Dec 31, 2026')).toBeVisible();
    });
    expect(screen.getAllByText('Current period')).toHaveLength(1);
  });

  it('opens the History of a Budget in another Book', async () => {
    const studio = testBook({ id: 'b-studio' as BookId, name: 'Studio', sortOrder: 1 });
    renderApp({
      path: '/plan/budgets/studio-b/history',
      seed: [
        ...ONBOARDED,
        ...bookSeed([studio]),
        budgetStatement(testBudget({ ...FOOD, id: 'studio-b' as BudgetId, bookId: studio.id })),
      ],
    });
    expect(await cards()).toHaveLength(2);
  });

  it('shows LoadError when the totals read fails, and Retry loads the cards', async () => {
    dayRead.fail = true;
    const user = userEvent.setup({ advanceTimers: vi.advanceTimersByTime });
    open(FOOD);
    expect(await screen.findByRole('alert')).toHaveTextContent('Could not load the budget.');
    dayRead.fail = false;
    await user.click(screen.getByRole('button', { name: 'Retry' }));
    expect(await cards()).toHaveLength(2);
  });
});
