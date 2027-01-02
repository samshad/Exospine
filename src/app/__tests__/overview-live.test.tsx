import { entrySeed, testEntry } from '@/db/testing';
import { budgetStatement, testBudget } from '@/db/testing/budget-fixture';
import type { BudgetId, Budget, CivilDate, EntryId, MinorUnits } from '@/domain';
import { moneyMatch, moneyText } from '@/test/money-text';
import { act, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { ONBOARDED, renderApp } from './helpers/render-app';

vi.mock('@/shared/lib/device-clock', async () =>
  (await import('@/test/mock-device-clock')).deviceClockMock(),
);

const day = (value: string) => value as CivilDate;
const lunch = (over: Parameters<typeof testEntry>[0] = {}) =>
  testEntry({
    id: 'lunch' as EntryId,
    title: 'Lunch',
    amount: 2500 as MinorUnits,
    occurredOn: day('2026-12-13'),
    ...over,
  });

beforeEach(() => {
  vi.useFakeTimers({ shouldAdvanceTime: true });
  vi.setSystemTime(new Date('2026-12-13T15:00:00Z'));
});
afterEach(() => {
  vi.useRealTimers();
});

function cashFlow(name = 'December cash flow') {
  return screen.getByRole('region', { name });
}

describe('Overview stays current', () => {
  it('updates after a save, a delete and an undo without a reload', async () => {
    renderApp({ path: '/overview', seed: [...ONBOARDED, ...entrySeed([lunch()])] });
    const user = userEvent.setup({ advanceTimers: vi.advanceTimersByTime });
    expect(
      await within(await screen.findByRole('region', { name: 'December cash flow' })).findByText(
        moneyMatch('−$25.00 CAD'),
      ),
    ).toBeInTheDocument();

    await user.click(await screen.findByRole('link', { name: '+ New Entry' }));
    const editor = await screen.findByRole('dialog', { name: 'New entry' });
    await user.type(await within(editor).findByLabelText('Amount'), '8');
    await user.click(within(editor).getByRole('button', { name: 'Groceries' }));
    await user.click(within(editor).getByRole('button', { name: 'Save' }));
    await waitFor(() => {
      expect(cashFlow()).toHaveTextContent(moneyText('−$33.00 CAD'));
    });
    expect(
      screen.getByRole('heading', { name: 'Recent Activity' }).closest('section'),
    ).toHaveTextContent('Groceries');

    await user.click(await screen.findByRole('button', { name: /Lunch/ }));
    const open = await screen.findByRole('dialog');
    await within(open).findByLabelText('Amount');
    await user.click(within(open).getByRole('button', { name: 'Delete' }));
    await screen.findByText('Entry deleted');
    await waitFor(() => {
      expect(cashFlow()).toHaveTextContent(moneyText('−$8.00 CAD'));
    });
    expect(screen.queryByRole('button', { name: /Lunch/ })).toBeNull();

    await user.click(screen.getByRole('button', { name: 'Undo' }));
    await waitFor(() => {
      expect(cashFlow()).toHaveTextContent(moneyText('−$33.00 CAD'));
    });
    expect(await screen.findByRole('button', { name: /Lunch/ })).toBeInTheDocument();
  });

  it('rolls the date, the month card and the window over at midnight on Dec 31', async () => {
    vi.setSystemTime(new Date('2027-01-01T03:58:00Z')); // Dec 31, 23:58 in Halifax
    renderApp({
      path: '/overview',
      seed: [
        ...ONBOARDED,
        ...entrySeed([
          lunch({ id: 'dec' as EntryId, title: 'Dec lunch', occurredOn: day('2026-12-30') }),
          lunch({ id: 'old' as EntryId, title: 'Oct 31 lunch', occurredOn: day('2026-10-31') }),
        ]),
      ],
    });
    expect(
      await screen.findByText('THURSDAY, DECEMBER 31, 2026 · Atlantic Time'),
    ).toBeInTheDocument();
    expect(await screen.findByRole('button', { name: /Oct 31 lunch/ })).toBeInTheDocument();
    await waitFor(() => {
      expect(cashFlow()).toHaveTextContent(moneyText('−$25.00 CAD'));
    });

    act(() => {
      vi.advanceTimersByTime(2 * 60 * 1000);
    });
    expect(await screen.findByText('FRIDAY, JANUARY 1, 2027 · Atlantic Time')).toBeInTheDocument();
    expect(await screen.findByRole('region', { name: 'January cash flow' })).toHaveTextContent(
      'No income or spending this month.',
    );
    await waitFor(() => {
      expect(screen.queryByRole('button', { name: /Oct 31 lunch/ })).toBeNull();
    });
    expect(screen.getByRole('button', { name: /Dec lunch/ })).toBeInTheDocument();
  });

  it('turns a due-today item overdue and brings in the new day at midnight (story 18)', async () => {
    vi.setSystemTime(new Date('2027-01-01T03:58:00Z')); // Dec 31, 23:58 in Halifax
    const waiting = (id: string, title: string, dueOn: string) =>
      lunch({
        id: id as EntryId,
        title,
        status: 'scheduled',
        scheduleKind: 'upcoming',
        occurredOn: day(dueOn),
        dueOn: day(dueOn),
      });
    renderApp({
      path: '/overview',
      seed: [
        ...ONBOARDED,
        ...entrySeed([
          waiting('rent', 'Rent', '2026-12-31'),
          waiting('gym', 'Gym', '2027-01-01'),
          waiting('tax', 'Tax', '2027-01-02'),
        ]),
      ],
    });
    const strip = () => screen.findByRole('region', { name: 'Due now' });
    expect(await within(await strip()).findByRole('button', { name: /Rent/ })).toBeVisible();
    expect(within(await strip()).queryByRole('button', { name: /Gym/ })).toBeNull();

    act(() => {
      vi.advanceTimersByTime(2 * 60 * 1000);
    });
    expect(await within(await strip()).findByRole('button', { name: /Gym/ })).toBeVisible();
    const names = within(await strip())
      .getAllByRole('listitem')
      .map((item) => item.textContent);
    expect(names).toHaveLength(2);
    expect(names[0]).toContain('Rent'); // overdue now, still first
    expect(names[1]).toContain('Gym');
    expect(within(await strip()).queryByRole('button', { name: /Tax/ })).toBeNull();
  });

  it('moves the cash-flow card to the new month in both views at midnight (story 30)', async () => {
    vi.setSystemTime(new Date('2027-01-01T03:58:00Z')); // Dec 31, 23:58 in Halifax
    renderApp({
      path: '/overview',
      seed: [
        ...ONBOARDED,
        ...entrySeed([
          lunch({ id: 'dec' as EntryId, title: 'Dec lunch', occurredOn: day('2026-12-30') }),
          lunch({
            id: 'jan' as EntryId,
            title: 'Jan lunch',
            occurredOn: day('2027-01-01'),
            amount: 4000 as MinorUnits, // differs from December, so a view stuck on December fails
          }),
        ]),
      ],
    });
    const user = userEvent.setup({ advanceTimers: vi.advanceTimersByTime });
    await user.click(
      await within(await screen.findByRole('region', { name: 'December cash flow' })).findByRole(
        'button',
        { name: 'Daily' },
      ),
    );
    const december = await screen.findByRole('table', { name: 'December cash flow (CAD)' });
    expect(within(december).getByRole('row', { name: /^30 / })).toHaveTextContent('$25.00 CAD');

    act(() => {
      vi.advanceTimersByTime(2 * 60 * 1000);
    });
    const january = await screen.findByRole('table', { name: 'January cash flow (CAD)' });
    expect(within(january).getByRole('row', { name: /^1 / })).toHaveTextContent('$40.00 CAD');
    expect(screen.queryByRole('table', { name: 'December cash flow (CAD)' })).toBeNull();

    await user.click(
      within(screen.getByRole('region', { name: 'January cash flow' })).getByRole('button', {
        name: 'Income vs spending',
      }),
    );
    await waitFor(() => {
      expect(cashFlow('January cash flow')).toHaveTextContent(moneyText('−$40.00 CAD'));
    });
    expect(cashFlow('January cash flow')).not.toHaveTextContent('$25.00');
  });

  it('drops an ended Budget and restarts a new period at midnight (story 47)', async () => {
    vi.setSystemTime(new Date('2027-01-01T03:58:00Z')); // Dec 31, 23:58 in Halifax
    const budget = (id: string, over: Partial<Budget> = {}) =>
      budgetStatement(
        testBudget({ id: id as BudgetId, name: id, startDate: day('2026-12-01'), ...over }),
      );
    renderApp({
      path: '/overview',
      seed: [
        ...ONBOARDED,
        budget('Food'),
        budget('Trip', { endDate: day('2026-12-31'), sortOrder: 1 }),
        ...entrySeed([lunch({ occurredOn: day('2026-12-30'), amount: 12000 as MinorUnits })]),
      ],
    });
    const card = () => screen.findByRole('region', { name: 'Budgets' });
    const food = await within(await card()).findByRole('link', { name: /Food/ });
    expect(food).toHaveTextContent('$480.00 CAD left of $600.00 CAD');
    expect(within(await card()).getByRole('link', { name: /Trip/ })).toBeVisible();

    act(() => {
      vi.advanceTimersByTime(2 * 60 * 1000);
    });
    await waitFor(() => {
      expect(
        within(screen.getByRole('region', { name: 'Budgets' })).queryByRole('link', {
          name: /Trip/,
        }),
      ).toBeNull();
    });
    expect(await within(await card()).findByRole('link', { name: /Food/ })).toHaveTextContent(
      '$600.00 CAD left of $600.00 CAD',
    );
  });

  it('shows the new day when the tab becomes visible a day later', async () => {
    renderApp({ path: '/overview', seed: [...ONBOARDED, ...entrySeed([lunch()])] });
    expect(
      await screen.findByText('SUNDAY, DECEMBER 13, 2026 · Atlantic Time'),
    ).toBeInTheDocument();
    const state = vi.spyOn(document, 'visibilityState', 'get').mockReturnValue('hidden');
    act(() => {
      document.dispatchEvent(new Event('visibilitychange'));
    });
    vi.setSystemTime(new Date('2026-12-14T15:00:00Z'));
    state.mockReturnValue('visible');
    act(() => {
      document.dispatchEvent(new Event('visibilitychange'));
    });
    expect(
      await screen.findByText('MONDAY, DECEMBER 14, 2026 · Atlantic Time'),
    ).toBeInTheDocument();
    state.mockRestore();
  });
});
