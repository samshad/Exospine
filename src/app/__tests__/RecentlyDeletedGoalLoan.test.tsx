import { goalStatement, testGoal } from '@/db/testing/goal-fixture';
import { loanStatement, testLoan } from '@/db/testing/loan-fixture';
import type {
  AccountId,
  CivilDate,
  DeleteTarget,
  Entry,
  GoalId,
  LoanId,
  MinorUnits,
} from '@/domain';
import { act, screen, waitFor, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { account, itemRow, lunch, NOW, renderBin } from './helpers/bin-app';
import { startClock } from './helpers/schedule-app';

const goal = testGoal({ id: 'g1' as GoalId, name: 'Holiday' });
const loan = testLoan({ id: 'l1' as LoanId, name: 'Loan to Sam' });
const waiting = lunch('w1', {
  title: 'Flights',
  goalId: goal.id,
  accountId: 'src' as AccountId,
  status: 'scheduled',
  occurredOn: '2027-01-10' as CivilDate,
  amount: 20000 as MinorUnits,
});
const principal = lunch('p1', {
  kind: 'loan-principal',
  title: 'Principal',
  loanId: loan.id,
  accountId: null,
  amount: 100000 as MinorUnits,
});
const goalTarget = (entries: Entry[]): DeleteTarget => ({ type: 'goal', goal, entries });
const loanTarget: DeleteTarget = { type: 'loan', loan, entries: [principal] };
const BIN = [
  { group: 'g', at: NOW - 2000, targets: [goalTarget([])] },
  { group: 'l', at: NOW - 1000, targets: [loanTarget] },
];
const SEEDS = [goalStatement(goal), loanStatement(loan)];
const IDS = 'SELECT id FROM recently_deleted';

const width = window.innerWidth;
beforeEach(() => {
  startClock();
  window.innerWidth = 360;
});
afterEach(() => {
  vi.useRealTimers();
  window.innerWidth = width;
});

type User = ReturnType<typeof renderBin>['user'];
const press = async (user: User, title: string, name: string) => {
  await user.click(within(await itemRow(title)).getByRole('button', { name }));
};
const forever = async (user: User, title: string) => {
  await press(user, title, 'Delete forever');
  const confirm = await screen.findByRole('dialog', { name: 'Delete forever?' });
  await user.click(within(confirm).getByRole('button', { name: 'Delete forever' }));
};

describe('Recently Deleted: Goal and Loan items (story 108)', () => {
  it('lists a binned Goal and Loan with badge, name and amount', async () => {
    renderBin(BIN, SEEDS);
    const goalRow = await itemRow('Holiday');
    expect(within(goalRow).getByText('Goal')).toBeVisible();
    expect(within(goalRow).getByText(/1,?000\.00 CAD/)).toBeVisible();
    const loanRow = await itemRow('Loan to Sam');
    expect(within(loanRow).getByText('Loan')).toBeVisible();
    expect(within(loanRow).getByText(/1,?000\.00 CAD/)).toBeVisible();
  });

  it('restores the Goal and the Loan, one at a time', async () => {
    const { user, rows } = renderBin(BIN, SEEDS);
    await press(user, 'Holiday', 'Restore');
    expect(await screen.findByText('Goal restored')).toBeVisible();
    expect(await rows('SELECT id FROM goals')).toEqual([{ id: 'g1' }]);
    expect(await rows(IDS)).toHaveLength(1);
    await press(user, 'Loan to Sam', 'Restore');
    expect(await screen.findByText('Loan restored')).toBeVisible();
    expect(await rows('SELECT id FROM loans')).toEqual([{ id: 'l1' }]);
    expect(await rows(IDS)).toEqual([]);
  });

  it('Delete forever removes the Goal and the Loan for good, with the toast', async () => {
    const { user, rows } = renderBin(BIN, SEEDS);
    await forever(user, 'Holiday');
    expect(await screen.findByText('Deleted forever: Holiday')).toBeVisible();
    await forever(user, 'Loan to Sam');
    expect(await screen.findByText('Deleted forever: Loan to Sam')).toBeVisible();
    expect(await rows(IDS)).toEqual([]);
    expect(await rows('SELECT id FROM goals')).toEqual([]);
    expect(await rows('SELECT id FROM loans')).toEqual([]);
  });
});

describe('Recently Deleted: a binned Goal follows an Account merge (B28)', () => {
  it('brings its Scheduled Entry back on the Account it was merged into', async () => {
    const { user, rows, router } = renderBin(
      [{ group: 'g', at: NOW - 1000, targets: [goalTarget([waiting])] }],
      [...SEEDS, account('src', 'Travel')],
    );
    await act(() => router.navigate('/accounts/src'));
    await user.click(await screen.findByRole('button', { name: 'Merge into…' }));
    const picker = await screen.findByRole('dialog', { name: 'Merge "Travel" into' });
    await user.click(within(picker).getByRole('button', { name: /Chequing/ }));
    const confirm = await screen.findByRole('dialog', { name: 'Merge into "Chequing"?' });
    await waitFor(() => {
      expect(within(confirm).getByRole('button', { name: 'Merge' })).toBeEnabled();
    });
    await user.click(within(confirm).getByRole('button', { name: 'Merge' }));
    await waitFor(async () => {
      expect(await rows("SELECT id FROM accounts WHERE id = 'src'")).toEqual([]);
    });
    await act(() => router.navigate('/settings/recently-deleted'));
    await press(user, 'Holiday', 'Restore');
    expect(await screen.findByText('Goal restored')).toBeVisible();
    expect(await rows("SELECT account_id AS a, goal_id AS g FROM entries WHERE id = 'w1'")).toEqual(
      [{ a: 'chq', g: 'g1' }],
    );
  });
});
