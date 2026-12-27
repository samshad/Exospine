import { accountStatement, entrySeed, testAccount, testEntry } from '@/db/testing';
import { goalStatement, testGoal } from '@/db/testing/goal-fixture';
import { loanRow, loanStatement, testLoan } from '@/db/testing/loan-fixture';
import type { AccountId, CivilDate, EntryId, GoalId, LoanId } from '@/domain';
import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import type * as GoalsRepository from '@/db/repositories/goals-repository';
import { listArchivedGoals, listGoals } from '@/db/repositories/goals-repository';
import type * as LoansRepository from '@/db/repositories/loans-repository';
import { listArchivedLoans, listLoans } from '@/db/repositories/loans-repository';

import { ONBOARDED, renderApp } from './helpers/render-app';

// Spies that pass through, so a test can tell when the Goal and Loan lists are read.
vi.mock('@/db/repositories/goals-repository', async (actual) => {
  const real = await actual<typeof GoalsRepository>();
  return {
    ...real,
    listGoals: vi.fn(real.listGoals),
    listArchivedGoals: vi.fn(real.listArchivedGoals),
  };
});
vi.mock('@/db/repositories/loans-repository', async (actual) => {
  const real = await actual<typeof LoansRepository>();
  return {
    ...real,
    listLoans: vi.fn(real.listLoans),
    listArchivedLoans: vi.fn(real.listArchivedLoans),
  };
});
vi.mock('@/shared/lib/device-clock', async () =>
  (await import('@/test/mock-device-clock')).deviceClockMock(),
);

const day = (value: string) => value as CivilDate;
const chq = 'chq' as AccountId;
const holiday = testGoal({ id: 'g-trip' as GoalId, name: 'Holiday' });
const sam = testLoan({ id: 'l-sam' as LoanId, name: 'Loan to Sam' });
const oldTrip = testGoal({ id: 'g-old' as GoalId, name: 'Old trip', isArchived: true });
const oldLoan = testLoan({ id: 'l-old' as LoanId, name: 'Old loan', isArchived: true });
const lists = [listGoals, listArchivedGoals, listLoans, listArchivedLoans];

beforeEach(() => {
  vi.useFakeTimers({ shouldAdvanceTime: true });
  vi.setSystemTime(new Date('2026-12-12T15:00:00Z'));
  window.sessionStorage.clear();
  // jsdom has no layout: 360 px is the narrow side of the panel's width query (a bottom drawer).
  window.innerWidth = 360;
  for (const list of lists) vi.mocked(list).mockClear();
});
afterEach(() => {
  vi.useRealTimers();
});

const ledger = () => [
  ...ONBOARDED,
  accountStatement(testAccount({ id: chq, name: 'Chequing' })),
  goalStatement(holiday),
  loanStatement(sam),
  goalStatement(oldTrip),
  loanStatement(oldLoan),
  ...entrySeed([
    testEntry({
      id: 'e1' as EntryId,
      title: 'Saved for trip',
      accountId: chq,
      goalId: holiday.id,
      occurredOn: day('2026-12-05'),
    }),
    testEntry({
      id: 'e2' as EntryId,
      title: 'Plain lunch',
      accountId: chq,
      occurredOn: day('2026-12-06'),
    }),
    loanRow('e3', sam.id, 'loan-principal', 100000, {
      title: 'Lent to Sam',
      accountId: chq,
      occurredOn: day('2026-12-07'),
    }),
    testEntry({
      id: 'e4' as EntryId,
      title: 'Saved for old trip',
      accountId: chq,
      goalId: oldTrip.id,
      occurredOn: day('2026-12-08'),
    }),
    loanRow('e5', oldLoan.id, 'loan-principal', 50000, {
      title: 'Lent long ago',
      accountId: chq,
      occurredOn: day('2026-12-09'),
    }),
  ]),
];

const row = (title: string) => screen.findByRole('button', { name: new RegExp(title) });
async function gone(title: string) {
  await waitFor(() => {
    expect(screen.queryByRole('button', { name: new RegExp(title) })).toBeNull();
  });
}

/** The page loaded with its list shown and the panel still closed. */
async function loadPage(path: string) {
  const user = userEvent.setup({ advanceTimers: vi.advanceTimersByTime });
  const { router } = renderApp({ path, seed: ledger() });
  await row('Plain lunch');
  return { user, router };
}

async function openPanel(path: string) {
  const { user, router } = await loadPage(path);
  await user.click(screen.getByRole('button', { name: /^More filters/ }));
  const panel = await screen.findByRole('dialog', { name: 'Filters' });
  return { user, router, panel };
}

describe('Entries Goal and Loan filters (story 111)', () => {
  it('filters by a Goal and shows its chip', async () => {
    const { user, router, panel } = await openPanel('/entries');
    expect(within(panel).getByRole('heading', { name: 'Goals' })).toBeVisible();
    await user.click(await within(panel).findByRole('checkbox', { name: 'Holiday' }));
    await user.click(within(panel).getByRole('button', { name: 'Apply' }));
    expect(await screen.findByText('Goal: Holiday')).toBeVisible();
    await gone('Plain lunch');
    await gone('Lent to Sam');
    await row('Saved for trip');
    expect(router.state.location.search).toBe('?goal=g-trip');
  });

  it('filters by No goal', async () => {
    const { user, panel } = await openPanel('/entries');
    await user.click(within(panel).getByRole('checkbox', { name: 'No goal' }));
    await user.click(within(panel).getByRole('button', { name: 'Apply' }));
    expect(await screen.findByText('Goal: No goal')).toBeVisible();
    await gone('Saved for trip');
    await row('Plain lunch');
  });

  it('filters by a Loan and shows its chip', async () => {
    const { user, panel } = await openPanel('/entries');
    expect(within(panel).getByRole('heading', { name: 'Loans' })).toBeVisible();
    await user.click(await within(panel).findByRole('checkbox', { name: 'Loan to Sam' }));
    await user.click(within(panel).getByRole('button', { name: 'Apply' }));
    expect(await screen.findByText('Loan: Loan to Sam')).toBeVisible();
    await gone('Plain lunch');
    await gone('Saved for trip');
    await row('Lent to Sam');
  });

  it('filters by No loan', async () => {
    const { user, panel } = await openPanel('/entries');
    await user.click(within(panel).getByRole('checkbox', { name: 'No loan' }));
    await user.click(within(panel).getByRole('button', { name: 'Apply' }));
    expect(await screen.findByText('Loan: No loan')).toBeVisible();
    await gone('Lent to Sam');
    await row('Plain lunch');
  });

  it('filters by the Loan entry type and shows "Type: Loan"', async () => {
    const { user, panel } = await openPanel('/entries');
    await user.click(within(panel).getByRole('checkbox', { name: 'Loan' }));
    await user.click(within(panel).getByRole('button', { name: 'Apply' }));
    expect(await screen.findByText('Type: Loan')).toBeVisible();
    await gone('Plain lunch');
    await gone('Saved for trip');
    await row('Lent to Sam');
  });

  it('names the Goal and Loan chips from an address without opening the panel', async () => {
    renderApp({ path: '/entries?goal=g-trip&loan=l-sam', seed: ledger() });
    expect(await screen.findByText('Goal: Holiday')).toBeVisible();
    expect(await screen.findByText('Loan: Loan to Sam')).toBeVisible();
    expect(screen.getByRole('button', { name: 'More filters (2)' })).toBeVisible();
  });

  it('drops a Goal or Loan id that names nothing (ADR 0018)', async () => {
    renderApp({ path: '/entries?goal=zz&loan=yy', seed: ledger() });
    await row('Plain lunch');
    await waitFor(() => {
      expect(screen.queryByText(/^(Goal|Loan):/)).toBeNull();
    });
    expect(screen.getByRole('button', { name: 'More filters' })).toBeVisible();
  });

  it('reads the Goal and Loan lists only when the panel opens or the filter names one', async () => {
    const { user } = await loadPage('/entries');
    for (const list of lists) expect(list).not.toHaveBeenCalled();
    await user.click(screen.getByRole('button', { name: /^More filters/ }));
    await waitFor(() => {
      expect(listGoals).toHaveBeenCalled();
      expect(listLoans).toHaveBeenCalled();
    });
    // Archived ones show only while picked, so a filter without ids never needs them.
    expect(listArchivedGoals).not.toHaveBeenCalled();
    expect(listArchivedLoans).not.toHaveBeenCalled();
  });

  it('reads only the Goal lists for an address that names a Goal', async () => {
    renderApp({ path: '/entries?goal=g-trip', seed: ledger() });
    expect(await screen.findByText('Goal: Holiday')).toBeVisible();
    expect(listGoals).toHaveBeenCalled();
    expect(listArchivedGoals).toHaveBeenCalled();
    expect(listLoans).not.toHaveBeenCalled();
    expect(listArchivedLoans).not.toHaveBeenCalled();
  });

  it('keeps an archived Goal or Loan named in the address, with its chip and its Entries', async () => {
    renderApp({ path: '/entries?goal=g-old', seed: ledger() });
    expect(await screen.findByText('Goal: Old trip')).toBeVisible();
    await row('Saved for old trip');
    await gone('Saved for trip');
    await gone('Lent long ago');
    expect(screen.getByRole('button', { name: 'More filters (1)' })).toBeVisible();
  });

  it('filters by an archived Loan named in the address', async () => {
    renderApp({ path: '/entries?loan=l-old', seed: ledger() });
    expect(await screen.findByText('Loan: Old loan')).toBeVisible();
    await row('Lent long ago');
    await gone('Lent to Sam');
    await gone('Saved for old trip');
  });

  it('shows an archived Goal or Loan in the panel only while it is picked, as for Budgets', async () => {
    const { panel } = await openPanel('/entries');
    await within(panel).findByRole('checkbox', { name: 'Holiday' });
    await within(panel).findByRole('checkbox', { name: 'Loan to Sam' });
    expect(within(panel).queryByRole('checkbox', { name: 'Old trip' })).toBeNull();
    expect(within(panel).queryByRole('checkbox', { name: 'Old loan' })).toBeNull();
  });

  it('shows a picked archived Goal and Loan, ticked, in the panel', async () => {
    const user = userEvent.setup({ advanceTimers: vi.advanceTimersByTime });
    renderApp({ path: '/entries?goal=g-old&loan=l-old', seed: ledger() });
    expect(await screen.findByText('Loan: Old loan')).toBeVisible();
    await user.click(screen.getByRole('button', { name: /^More filters/ }));
    const panel = await screen.findByRole('dialog', { name: 'Filters' });
    expect(within(panel).getByRole('checkbox', { name: 'Old trip' })).toBeChecked();
    expect(within(panel).getByRole('checkbox', { name: 'Old loan' })).toBeChecked();
  });
});
