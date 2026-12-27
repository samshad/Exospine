import {
  accountStatement,
  categorySeed,
  entrySeed,
  testAccount,
  testCategory,
  testEntry,
} from '@/db/testing';
import { budgetStatement, testBudget } from '@/db/testing/budget-fixture';
import type { AccountId, BudgetId, CategoryId, CivilDate, EntryId, MinorUnits } from '@/domain';
import { act, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { useBookScopeStore } from '../state/book-scope-store';
import { ONBOARDED, renderApp } from './helpers/render-app';

vi.mock('@/shared/lib/device-clock', async () =>
  (await import('@/test/mock-device-clock')).deviceClockMock(),
);

const day = (value: string) => value as CivilDate;
const eid = (value: string) => value as EntryId;
const food = 'cat-food' as CategoryId;
const FOOD_BUDGET = testBudget({
  id: 'bud-food' as BudgetId,
  name: 'Meals',
  startDate: day('2026-12-01'),
  includedCategoryIds: [food],
});

beforeEach(() => {
  vi.useFakeTimers({ shouldAdvanceTime: true });
  vi.setSystemTime(new Date('2026-12-12T15:00:00Z'));
  window.sessionStorage.clear();
});
afterEach(() => {
  vi.useRealTimers();
  act(() => {
    useBookScopeStore.setState({ scope: { kind: 'all' } });
  });
});

const ledger = () => [
  ...ONBOARDED,
  accountStatement(testAccount({ id: 'chq' as AccountId, name: 'Chequing' })),
  ...categorySeed([
    testCategory({ id: food, name: 'Food' }),
    testCategory({ id: 'cat-fun' as CategoryId, name: 'Fun' }),
  ]),
  budgetStatement(FOOD_BUDGET),
  ...entrySeed([
    testEntry({
      id: eid('a'),
      title: 'Groceries run',
      categoryId: food,
      accountId: 'chq' as AccountId,
      occurredOn: day('2026-12-05'),
    }),
    testEntry({
      id: eid('b'),
      title: 'Cinema',
      categoryId: 'cat-fun' as CategoryId,
      accountId: 'chq' as AccountId,
      occurredOn: day('2026-12-06'),
    }),
    testEntry({
      id: eid('c'),
      title: 'Old groceries',
      categoryId: food,
      accountId: 'chq' as AccountId,
      amount: 500 as MinorUnits,
      occurredOn: day('2026-11-20'),
    }),
  ]),
];

const row = (title: string) => screen.findByRole('button', { name: new RegExp(title) });
async function gone(title: string) {
  await waitFor(() => {
    expect(screen.queryByRole('button', { name: new RegExp(title) })).toBeNull();
  });
}

describe('Entries Budget filter (story 91)', () => {
  it('picks a Budget in the panel, shows its chip and narrows the list', async () => {
    const user = userEvent.setup();
    const { router } = renderApp({ path: '/entries', seed: ledger() });
    await row('Cinema');
    await user.click(screen.getByRole('button', { name: 'More filters' }));
    const panel = await screen.findByRole('dialog', { name: 'Filters' });
    expect(within(panel).getByRole('heading', { name: 'Budgets' })).toBeVisible();
    await user.click(within(panel).getByRole('checkbox', { name: 'Meals' }));
    await user.click(within(panel).getByRole('button', { name: 'Apply' }));
    expect(await screen.findByText('Budget: Meals')).toBeVisible();
    await gone('Cinema');
    expect(router.state.location.search).toBe('?budget=bud-food');
    expect(screen.getByRole('button', { name: 'More filters (1)' })).toBeVisible();
  });

  it('offers No budget and shows it in the chip', async () => {
    const user = userEvent.setup();
    renderApp({ path: '/entries?nobudget=1', seed: ledger() });
    await row('Cinema');
    expect(await screen.findByText('Budget: No budget')).toBeVisible();
    await gone('Groceries run');
    await user.click(screen.getByRole('button', { name: 'More filters (1)' }));
    const panel = await screen.findByRole('dialog', { name: 'Filters' });
    expect(within(panel).getByRole('checkbox', { name: 'No budget' })).toBeChecked();
  });

  it('drops a Budget id that names no Budget (ADR 0018)', async () => {
    renderApp({ path: '/entries?budget=zz', seed: ledger() });
    await row('Cinema');
    await row('Groceries run');
    expect(screen.queryByText(/^Budget:/)).toBeNull();
    expect(screen.getByRole('button', { name: 'More filters' })).toBeVisible();
  });
});

describe('Show all on Budget detail (stories 92, 93)', () => {
  it('links to Entries with the Budget and its period, and lists what the detail lists', async () => {
    const user = userEvent.setup();
    const { router } = renderApp({ path: '/plan/budgets/bud-food', seed: ledger() });
    const link = await screen.findByRole('link', { name: 'Show all' });
    expect(link).toHaveAttribute('href', '/entries?budget=bud-food&from=2026-12-01&to=2026-12-31');
    await screen.findByRole('button', { name: /Groceries run/ });
    await user.click(link);
    await row('Groceries run');
    expect(router.state.location.pathname).toBe('/entries');
    expect(await screen.findByText('Budget: Meals')).toBeVisible();
    await gone('Cinema');
    await gone('Old groceries');
  });

  it('adds no status rule: a Scheduled Entry the Budget counts stays off the Entries page', async () => {
    renderApp({
      path: '/entries?budget=bud-food&from=2026-12-01&to=2026-12-31',
      seed: [
        ...ledger(),
        ...entrySeed([
          testEntry({
            id: eid('s'),
            title: 'Planned feast',
            status: 'scheduled',
            categoryId: food,
            accountId: 'chq' as AccountId,
            occurredOn: day('2026-12-20'),
          }),
        ]),
      ],
    });
    await row('Groceries run');
    expect(screen.queryByRole('button', { name: /Planned feast/ })).toBeNull();
  });
});
