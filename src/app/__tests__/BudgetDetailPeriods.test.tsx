import { entrySeed, testEntry } from '@/db/testing';
import { budgetStatement, testBudget } from '@/db/testing/budget-fixture';
import type { Budget, BudgetId, CivilDate, EntryId, MinorUnits } from '@/domain';
import { screen } from '@testing-library/react';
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
const SPENT = (id: string, cents: number, on: string) =>
  testEntry({ id: id as EntryId, occurredOn: date(on), amount: cents as MinorUnits });

function open(budget: Partial<Budget>, query = '', entries: ReturnType<typeof entrySeed> = []) {
  return renderApp({
    path: `/plan/budgets/${budget.id ?? 'food'}${query}`,
    seed: [...ONBOARDED, budgetStatement(testBudget(budget)), ...entries],
  });
}

describe('Budget detail periods (stories 56 to 58)', () => {
  it('shows no stepper while ?period is not in the address (§10 item 11)', async () => {
    open(FOOD);
    await screen.findByRole('heading', { name: 'Food' });
    expect(screen.queryByRole('button', { name: 'Previous period' })).not.toBeInTheDocument();
  });

  it('has no History link while the stepper shows (story 107)', async () => {
    open(FOOD, '?period=0');
    await screen.findByText('Current period');
    expect(screen.queryByRole('link', { name: 'History' })).not.toBeInTheDocument();
  });

  it('shows the stepper with "Current period" at ?period=0 and no way past today (story 56)', async () => {
    open(FOOD, '?period=0');
    expect(await screen.findByText('Current period')).toBeVisible();
    expect(screen.getByRole('button', { name: 'Next period' })).toHaveAttribute(
      'aria-disabled',
      'true',
    );
    expect(screen.getByRole('button', { name: 'Previous period' })).not.toHaveAttribute(
      'aria-disabled',
      'true',
    );
  });

  it('names the arrow in a tooltip, as the Accounts period bar does (R214)', async () => {
    const user = userEvent.setup({ advanceTimers: vi.advanceTimersByTime });
    open(FOOD, '?period=0');
    await user.hover(await screen.findByRole('button', { name: 'Previous period' }));
    expect(await screen.findByRole('tooltip')).toHaveTextContent('Previous period');
  });

  it('steps back to a past period with its own Entries and steps forward again (story 56)', async () => {
    const user = userEvent.setup();
    open(
      FOOD,
      '?period=0',
      entrySeed([SPENT('dec', 1000, '2026-12-03'), SPENT('nov', 2000, '2026-11-10')]),
    );
    // The stepper's range sits just above its caption (the trajectory legend and table repeat it).
    const stepperRange = async (caption: string) =>
      (await screen.findByText(caption)).previousElementSibling?.textContent;
    expect(await stepperRange('Current period')).toBe('Dec 1, 2026 \u2013 Dec 31, 2026');
    await user.click(screen.getByRole('button', { name: 'Previous period' }));
    expect(await stepperRange('Past period')).toBe('Nov 1, 2026 \u2013 Nov 30, 2026');
    expect(await screen.findByRole('heading', { name: /Nov 10/ })).toBeVisible();
    expect(screen.queryByRole('heading', { name: /Dec 3/ })).not.toBeInTheDocument();
    expect(screen.queryByText(/\/day/)).not.toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: 'Next period' }));
    expect(await screen.findByText('Current period')).toBeVisible();
  });

  it('disables Previous at the first period (story 56)', async () => {
    open(FOOD, '?period=1');
    expect(await screen.findByText('Past period')).toBeVisible();
    expect(screen.getByRole('button', { name: 'Previous period' })).toHaveAttribute(
      'aria-disabled',
      'true',
    );
  });

  it('shows the first period of a Budget that has not started, with no pace line (story 57)', async () => {
    open({ ...FOOD, startDate: date('2027-03-01') });
    expect(await screen.findByText('From Mar 1, 2027 \u2013 Mar 31, 2027')).toBeVisible();
    expect(screen.queryByText(/\/day/)).not.toBeInTheDocument();
  });

  it('shows the last period of an ended Budget, with no pace line (story 58)', async () => {
    open({
      ...FOOD,
      periodUnit: 'custom',
      startDate: date('2026-10-01'),
      endDate: date('2026-10-31'),
    });
    expect(await screen.findByText('From Oct 1, 2026 \u2013 Oct 31, 2026')).toBeVisible();
    expect(screen.queryByText(/\/day/)).not.toBeInTheDocument();
  });

  it('shows no stepper on a one-time Budget, even with ?period (§10 item 11)', async () => {
    open(
      { ...FOOD, periodUnit: 'custom', startDate: date('2026-12-01'), endDate: date('2026-12-20') },
      '?period=0',
    );
    expect(await screen.findByText('From Dec 1, 2026 \u2013 Dec 20, 2026')).toBeVisible();
    expect(screen.queryByRole('button', { name: 'Previous period' })).not.toBeInTheDocument();
  });

  it('reads "From <start>" for a Budget with no end (§10 item 8)', async () => {
    open({ ...FOOD, periodUnit: 'custom', startDate: date('2026-12-01'), endDate: null });
    expect(await screen.findByText('From Dec 1, 2026')).toBeVisible();
  });
});
