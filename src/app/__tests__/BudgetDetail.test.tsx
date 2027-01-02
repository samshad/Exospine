import { bookSeed, entrySeed, testBook, testEntry } from '@/db/testing';
import { budgetStatement, testBudget } from '@/db/testing/budget-fixture';
import {
  type BookId,
  type Budget,
  type BudgetId,
  type CategoryId,
  type CivilDate,
  type EntryId,
  HOME_BOOK_ID,
  type MinorUnits,
} from '@/domain';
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
});

const date = (text: string) => text as CivilDate;
const FOOD: Partial<Budget> = {
  id: 'food' as BudgetId,
  name: 'Food',
  startDate: date('2026-12-01'),
};
const SPENT = (id: string, cents: number, on = '2026-12-05') =>
  testEntry({ id: id as EntryId, occurredOn: date(on), amount: cents as MinorUnits });
const SPENT_PREF = {
  sql: "INSERT INTO device_preferences (key, value) VALUES ('budgetTotalDisplay', 'spent')",
  params: [],
};

function open(
  budget: Partial<Budget>,
  entries: ReturnType<typeof entrySeed> = [],
  extra: ReturnType<typeof budgetStatement>[] = [],
) {
  return renderApp({
    path: `/plan/budgets/${budget.id ?? 'food'}`,
    seed: [...ONBOARDED, budgetStatement(testBudget(budget)), ...entries, ...extra],
  });
}

describe('Budget detail (stories 48 to 55, 61)', () => {
  it('shows the kicker, name, period, hero, limit and On track badge (stories 48, 49, 51)', async () => {
    open(FOOD, entrySeed([SPENT('e1', 12000)]));
    expect(await screen.findByRole('heading', { name: 'Food' })).toBeVisible();
    expect(screen.getByText('Expense budget')).toBeVisible();
    expect(screen.getByText('From Dec 1, 2026 \u2013 Dec 31, 2026')).toBeVisible();
    expect(await screen.findByRole('button', { name: /Remaining/ })).toHaveTextContent(
      '$480.00 CAD',
    );
    expect(screen.getByText('of')).toBeVisible();
    expect(screen.getByText('On track')).toBeVisible();
    expect(screen.getByRole('progressbar', { name: 'Food' })).toBeVisible();
  });

  it('switches the hero to Spent on tap and remembers it (story 49)', async () => {
    const user = userEvent.setup();
    const view = open(FOOD, entrySeed([SPENT('e1', 12000)]));
    await user.click(await screen.findByRole('button', { name: /Remaining/ }));
    expect(await screen.findByRole('button', { name: /Spent/ })).toHaveTextContent('$120.00 CAD');

    await act(async () => {
      await view.router.navigate('/plan/budgets');
    });
    expect(screen.queryByRole('heading', { name: 'Food' })).not.toBeInTheDocument();
    await act(async () => {
      await view.router.navigate('/plan/budgets/food');
    });
    expect(await screen.findByRole('button', { name: /Spent/ })).toHaveTextContent('$120.00 CAD');
  });

  it('shows the hero as Spent when the saved preference says so (story 49)', async () => {
    open(FOOD, entrySeed([SPENT('e1', 12000)]), [SPENT_PREF]);
    expect(await screen.findByRole('button', { name: /Spent/ })).toHaveTextContent('$120.00 CAD');
  });

  it('shows Overspent in red as a positive amount with the Over badge (stories 50, 51)', async () => {
    open(FOOD, entrySeed([SPENT('e1', 45000), SPENT('e2', 20000, '2026-12-06')]));
    const hero = await screen.findByRole('button', { name: /Overspent/ });
    expect(hero).toHaveTextContent('$50.00 CAD');
    expect(within(hero).getByText('$50.00 CAD')).toHaveClass('text-destructive');
    expect(screen.getByText('Over')).toBeVisible();
    expect(screen.getByText('Over')).toHaveAttribute('data-variant', 'destructive');
    expect(screen.getByTestId('meter-fill')).toHaveClass('bg-destructive');
    expect(screen.getByTestId('meter-badge')).toHaveClass('bg-destructive');
  });

  it('shows Exceeded for an Income Budget over its target (story 49)', async () => {
    open(
      { ...FOOD, id: 'pay' as BudgetId, name: 'Pay', side: 'income', amount: 1000 as MinorUnits },
      entrySeed([
        testEntry({
          id: 'in1' as EntryId,
          categoryId: 'cat-salary' as CategoryId,
          direction: 'inflow',
          occurredOn: date('2026-12-05'),
          amount: 1500 as MinorUnits,
        }),
      ]),
    );
    expect(await screen.findByRole('button', { name: /Exceeded/ })).toHaveTextContent('$5.00 CAD');
    expect(screen.getByText('Income budget')).toBeVisible();
    expect(screen.getByTestId('meter-fill')).not.toHaveClass('bg-destructive');
    expect(screen.getByTestId('meter-badge')).toHaveTextContent('150%');
    expect(screen.getByTestId('meter-badge')).not.toHaveClass('bg-destructive');
    expect(screen.getByText('Reached')).not.toHaveAttribute('data-variant', 'destructive');
  });

  it('shows the four metrics, Scheduled only when above 0 (story 50)', async () => {
    open(
      FOOD,
      entrySeed([
        SPENT('e1', 12000),
        testEntry({
          id: 'sc1' as EntryId,
          status: 'scheduled',
          occurredOn: date('2026-12-20'),
          amount: 3000 as MinorUnits,
        }),
      ]),
    );
    expect(await screen.findByText('Scheduled')).toBeVisible();
    expect(screen.getByText('$30.00 CAD')).toBeVisible();
    expect(screen.getByText('Budget')).toBeVisible();
    const metrics = [...document.querySelectorAll('dl > div')].map((metric) =>
      [...metric.children].map((part) => part.textContent),
    );
    expect(metrics).toEqual([
      ['Spent', '$120.00 CAD'],
      ['Remaining', '$480.00 CAD'],
      ['Budget', '$600.00 CAD'],
      ['Scheduled', '$30.00 CAD'],
    ]);
  });

  it('leaves Scheduled out when nothing is waiting (story 50)', async () => {
    open(FOOD, entrySeed([SPENT('e1', 12000)]));
    await screen.findByText('Budget');
    expect(screen.queryByText('Scheduled')).not.toBeInTheDocument();
  });

  it('shows a pace line (story 52)', async () => {
    open(FOOD, entrySeed([SPENT('e1', 12000)]));
    const line = await screen.findByText(/\/day remaining for/);
    expect(line).toBeVisible();
    expect(line).toHaveTextContent(/^\$24\.00 CAD\/day remaining for 20 days$/);
  });

  it('shows the Over by pace line once over (story 52)', async () => {
    open(FOOD, entrySeed([SPENT('e1', 70000)]));
    expect(await screen.findByText(/Over by/)).toHaveTextContent(
      /^Over by \$100\.00 CAD · 20 days left$/,
    );
  });

  it('lists the counted Entries newest first by day (story 54)', async () => {
    open(FOOD, entrySeed([SPENT('e1', 1000, '2026-12-03'), SPENT('e2', 2000, '2026-12-09')]));
    expect(await screen.findByRole('heading', { name: /Dec 9/ })).toBeVisible();
    const headings = screen.getAllByRole('heading', { level: 3 });
    expect(headings.map((h) => h.textContent)).toEqual([
      expect.stringContaining('Dec 9'),
      expect.stringContaining('Dec 3'),
    ]);
  });

  it('says so when no Entry counts yet (story 54)', async () => {
    open(FOOD);
    expect(await screen.findByText('No entries count in this budget yet.')).toBeVisible();
  });

  it('opens New Entry from a Manual Budget with the Budget linked (story 55, 03 s2.5.3)', async () => {
    const user = userEvent.setup();
    open({ ...FOOD, kind: 'manual' });
    await user.click(await screen.findByRole('link', { name: 'New Entry' }));
    expect(await screen.findByRole('dialog')).toBeVisible();
    expect(await screen.findByRole('combobox', { name: /Budget/ })).toHaveTextContent('Food');
  });

  it('opens New Entry from an Automatic Budget with no Budget link (03 s2.5.3)', async () => {
    const user = userEvent.setup();
    open(FOOD);
    const link = await screen.findByRole('link', { name: 'New Entry' });
    expect(link).toHaveAttribute('href', `/entries/new?side=expense&book=${HOME_BOOK_ID}`);
    await user.click(link);
    expect(await screen.findByRole('dialog')).toBeVisible();
    // The fields are there, so a Budget field would be too.
    await screen.findByLabelText('Amount');
    expect(screen.queryByRole('combobox', { name: /Budget/ })).toBeNull();
  });

  it('has History first in the header of a repeating Budget, then Category limits, Edit (story 107)', async () => {
    open(FOOD);
    await screen.findByRole('heading', { name: 'Food' });
    const header = ['History', 'Category limits', 'Edit', 'New Entry'];
    const links = screen
      .getAllByRole('link')
      .map((link) => link.textContent)
      .filter((text) => header.includes(text));
    expect(links).toEqual(header);
    expect(screen.getByRole('link', { name: 'History' })).toHaveAttribute(
      'href',
      '/plan/budgets/food/history',
    );
    expect(screen.getByRole('link', { name: 'Edit' })).toHaveAttribute(
      'href',
      '/plan/budgets/food/edit',
    );
    expect(screen.getByRole('link', { name: 'Category limits' })).toHaveAttribute(
      'href',
      '/plan/budgets/food/limits',
    );
  });

  it('has no History for a one-time or an ongoing Budget (story 107)', async () => {
    const { unmount } = open({
      ...FOOD,
      periodUnit: 'custom',
      periodLength: 1,
      endDate: date('2026-12-31'),
    });
    await screen.findByRole('heading', { name: 'Food' });
    expect(screen.queryByRole('link', { name: 'History' })).not.toBeInTheDocument();
    unmount();
    open({ ...FOOD, periodUnit: 'custom', periodLength: 1, endDate: null });
    await screen.findByRole('heading', { name: 'Food' });
    expect(screen.queryByRole('link', { name: 'History' })).not.toBeInTheDocument();
  });

  it('has "Show all" on the Entries heading, linking to Entries for this Budget and period (story 93)', async () => {
    open(FOOD);
    const link = await screen.findByRole('link', { name: 'Show all' });
    expect(link).toHaveAttribute('href', '/entries?budget=food&from=2026-12-01&to=2026-12-31');
    expect(link.parentElement).toContainElement(screen.getByRole('heading', { name: 'Entries' }));
  });

  it('has no end date in "Show all" for a Budget that never ends', async () => {
    open({ ...FOOD, periodUnit: 'custom', periodLength: 1, endDate: null });
    const link = await screen.findByRole('link', { name: 'Show all' });
    expect(link).toHaveAttribute('href', '/entries?budget=food&from=2026-12-01');
  });

  it('marks an archived Budget (story 48)', async () => {
    open({ ...FOOD, isArchived: true });
    expect(await screen.findByText('Archived')).toBeVisible();
  });

  it('shows the shared too-large text and no pace line or band (story 61)', async () => {
    open(
      FOOD,
      entrySeed([
        SPENT('big1', Number.MAX_SAFE_INTEGER),
        SPENT('big2', Number.MAX_SAFE_INTEGER, '2026-12-06'),
      ]),
    );
    expect((await screen.findAllByText(/too large/i)).length).toBeGreaterThan(0);
    expect(screen.queryByText(/\/day/)).not.toBeInTheDocument();
    expect(screen.queryByRole('progressbar')).not.toBeInTheDocument();
  });

  it('shows the refund note when refunds outweigh spending (Q2)', async () => {
    open(
      FOOD,
      entrySeed([
        testEntry({
          id: 'rf' as EntryId,
          direction: 'inflow',
          occurredOn: date('2026-12-05'),
          amount: 1000 as MinorUnits,
        }),
      ]),
    );
    expect(await screen.findByText('Refunds are more than spending this period.')).toBeVisible();
  });
});

describe('Studio Book Budget', () => {
  it('opens a Budget of another Book', async () => {
    const studio = testBook({ id: 'b-studio' as BookId, name: 'Studio', sortOrder: 1 });
    renderApp({
      path: '/plan/budgets/studio-b',
      seed: [
        ...ONBOARDED,
        ...bookSeed([studio]),
        budgetStatement(
          testBudget({
            ...FOOD,
            id: 'studio-b' as BudgetId,
            name: 'Studio food',
            bookId: studio.id,
          }),
        ),
      ],
    });
    expect(await screen.findByRole('heading', { name: 'Studio food' })).toBeVisible();
  });
});
