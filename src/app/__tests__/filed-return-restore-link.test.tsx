import type { Statement } from '@/db';
import { deleteBundleStatements } from '@/db/repositories/recently-deleted-repository';
import { entrySeed, loanRow, testLoan } from '@/db/testing';
import { budgetStatement, testBudget } from '@/db/testing/budget-fixture';
import { goalStatement, testGoal } from '@/db/testing/goal-fixture';
import { loanStatement } from '@/db/testing/loan-fixture';
import {
  type AccountId,
  type BudgetId,
  buildDeleteBundle,
  type CivilDate,
  type DeleteTarget,
  type Entry,
  type GoalId,
  type LoanId,
  utcMillis,
} from '@/domain';
import { screen, waitFor, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { account, entryTarget, itemRow, NOW } from './helpers/bin-app';
import { openFiled } from './helpers/filed-app';
import { startClock } from './helpers/schedule-app';
import { purchase, sale, SHOP, taxSeed } from './helpers/tax-entry-seed';
import { taxFiling } from './helpers/tax-filing-seed';

vi.mock('@/shared/lib/device-clock', async () =>
  (await import('@/test/mock-device-clock')).deviceClockMock(),
);
beforeEach(startClock);
afterEach(() => {
  vi.useRealTimers();
});

const TITLE = 'Restore into a filed tax period?';
const ASKS =
  'This entry is dated inside Q3 2026, which you already filed. Restoring it changes that return.';

const budget = testBudget({ id: 'bud' as BudgetId, name: 'Eating out', kind: 'manual' });
const goal = testGoal({ id: 'g1' as GoalId, name: 'Holiday' });
const loan = testLoan({ id: 'l1' as LoanId, name: 'Loan to Sam', bookId: SHOP.id });
const principal = loanRow('p1', loan.id, 'loan-principal', 100000, {
  bookId: SHOP.id,
  accountId: null,
  categoryId: null,
  occurredOn: '2026-08-01' as CivilDate,
});
const budgetTarget: DeleteTarget = {
  type: 'budget',
  budget,
  limits: [],
  manualEntryIds: [],
  excludedEntryIds: [],
};

interface Linked {
  seed: Statement[];
  target: DeleteTarget;
}
const BUDGET: Linked = { seed: [budgetStatement(budget)], target: budgetTarget };
const GOAL: Linked = { seed: [goalStatement(goal)], target: { type: 'goal', goal, entries: [] } };
const LOAN: Linked = {
  seed: [loanStatement(loan), ...entrySeed([principal])],
  target: { type: 'loan', loan, entries: [principal] },
};

/** The app on Recently Deleted: the Entry, and each linked item deleted after it. */
function openBin(entry: Entry, linked: readonly Linked[], ...more: Statement[]) {
  const deleted = (target: DeleteTarget, group: string) =>
    deleteBundleStatements(buildDeleteBundle([target], utcMillis(NOW - 1000), group));
  return openFiled(
    '/settings/recently-deleted',
    taxSeed(
      taxFiling('q3'),
      ...more,
      ...linked.flatMap(({ seed }) => seed),
      ...entrySeed([entry]),
      ...deleted(entryTarget(entry), 'e'),
      ...linked.flatMap(({ target }, i) => deleted(target, `l${String(i)}`)),
    ),
  );
}

type App = ReturnType<typeof openBin>;
const restore = async ({ user }: App) => {
  await user.click(within(await itemRow('s1')).getByRole('button', { name: 'Restore' }));
};
const dialogNamed = (name: string) => screen.findByRole('dialog', { name });
const press = async ({ user }: App, dialog: string, name: string) => {
  await user.click(within(await dialogNamed(dialog)).getByRole('button', { name }));
};
const entries = ({ rows }: App) =>
  rows("SELECT kind, manual_budget_id, goal_id, loan_id FROM entries WHERE id = 's1'");
const noQuestion = () => {
  expect(screen.queryByRole('dialog', { name: TITLE })).toBeNull();
};
const closed = () =>
  waitFor(() => {
    expect(screen.queryByRole('dialog')).toBeNull();
  });

describe('Restore with a closed Account into a filed period', () => {
  const OLD = 'Account is closed';

  it('keeps the dialog and the picked Account on "Cancel"; a second try restores', async () => {
    const app = openBin(
      sale('s1', { accountId: 'old' as AccountId }),
      [],
      account('old', 'Old', true),
    );
    await restore(app);
    const picker = () => dialogNamed(OLD).then((dialog) => within(dialog).getByRole('combobox'));
    await app.user.click(await picker());
    await app.user.click(screen.getByRole('option', { name: 'Business Chequing · CAD' }));
    noQuestion();
    await press(app, OLD, 'Restore');
    await press(app, TITLE, 'Cancel');
    await waitFor(noQuestion);
    expect(await picker()).toHaveTextContent('Business Chequing · CAD');
    expect(screen.queryByText(/Entry restored|Could not restore/)).toBeNull();
    expect(await entries(app)).toEqual([]);

    await press(app, OLD, 'Restore');
    await press(app, TITLE, 'Restore anyway');
    expect(await screen.findByText('Entry restored')).toBeVisible();
    await closed();
    expect(await app.rows("SELECT account_id FROM entries WHERE id = 's1'")).toEqual([
      { account_id: 'biz' },
    ]);
  });

  it('has the classes that keep a long name inside the dialog', async () => {
    const app = openBin(
      sale('s1', { accountId: 'old' as AccountId }),
      [],
      account('old', 'Old', true),
    );
    await restore(app);
    const dialog = await dialogNamed(OLD);
    // jsdom does not lay out, so the classes are what can be seen.
    expect(dialog).toHaveClass('grid-cols-1');
    expect(within(dialog).getByText(OLD)).toHaveClass('wrap-anywhere');
    expect(within(dialog).getByText(/is closed\. Pick/)).toHaveClass('wrap-anywhere');
  });
});

const KINDS = [
  {
    noun: 'budget',
    dialog: 'Budget is in Recently Deleted',
    linked: BUDGET,
    entry: purchase('s1', { manualBudgetId: budget.id }),
    both: { kind: 'standard', manual_budget_id: 'bud', goal_id: null, loan_id: null },
  },
  {
    noun: 'goal',
    dialog: 'Goal is in Recently Deleted',
    linked: GOAL,
    entry: sale('s1', { goalId: goal.id }),
    both: { kind: 'standard', manual_budget_id: null, goal_id: 'g1', loan_id: null },
  },
  {
    noun: 'loan',
    dialog: 'Loan is in Recently Deleted',
    linked: LOAN,
    entry: sale('s1', { kind: 'loan-payment', loanId: loan.id, taxRate: null, taxAmount: null }),
    both: { kind: 'loan-payment', manual_budget_id: null, goal_id: null, loan_id: 'l1' },
  },
] as const;
const ALONE = { kind: 'standard', manual_budget_id: null, goal_id: null, loan_id: null };

describe.each(KINDS)(
  'Restore into a filed period, with the $noun in Recently Deleted',
  ({ noun, dialog, linked, entry, both }) => {
    it.each([
      ['Restore both', both],
      [`Restore without ${noun}`, ALONE],
    ])('%s asks, keeps the dialog on "Cancel", then restores', async (button, row) => {
      const app = openBin(entry, [linked]);
      await restore(app);
      await dialogNamed(dialog);
      noQuestion();
      await press(app, dialog, button);
      expect(within(await dialogNamed(TITLE)).getByText(ASKS)).toBeVisible();
      await press(app, TITLE, 'Cancel');
      await waitFor(noQuestion);
      expect(await dialogNamed(dialog)).toBeVisible();
      expect(screen.queryByText(/Entry restored|Could not restore/)).toBeNull();
      expect(await entries(app)).toEqual([]);
      expect(await app.rows('SELECT id FROM recently_deleted')).toHaveLength(2);

      await press(app, dialog, button);
      await press(app, TITLE, 'Restore anyway');
      expect(await screen.findByText('Entry restored')).toBeVisible();
      await closed();
      expect(await entries(app)).toEqual([row]);
    });
  },
);

describe.each(KINDS.filter(({ noun }) => noun !== 'loan'))(
  'Restore both, once the $noun has left Recently Deleted',
  ({ noun, dialog, linked, entry }) => {
    it('still asks for the Entry that comes back alone, then writes it once', async () => {
      const app = openBin(entry, [linked]);
      await restore(app);
      await dialogNamed(dialog);
      // As another tab would, while the dialog is open: the linked item is gone for good.
      await app.rows("DELETE FROM recently_deleted WHERE group_id = 'l0'");
      await press(app, dialog, 'Restore both');
      expect(within(await dialogNamed(TITLE)).getByText(ASKS)).toBeVisible();
      expect(await entries(app)).toEqual([]);
      await press(app, TITLE, 'Restore anyway');
      const told = `Entry restored. Its link to the ${noun} was removed.`;
      expect(await screen.findByText(told)).toBeVisible();
      await closed();
      expect(await entries(app)).toHaveLength(1);
      expect(await app.rows('SELECT id FROM budgets UNION ALL SELECT id FROM goals')).toEqual([]);
      expect(await app.rows('SELECT id FROM recently_deleted')).toEqual([]);
    });
  },
);

describe('Restore into a filed period, with a second choice to follow', () => {
  const BUDGET_ASKS = 'Budget is in Recently Deleted';
  const GOAL_ASKS = 'Goal is in Recently Deleted';
  const entry = purchase('s1', { manualBudgetId: budget.id, goalId: goal.id });

  it.each([
    ['Restore both', 'Restore both'],
    ['Restore without budget', 'Restore without goal'],
  ])('%s, then %s: asks only at the last answer', async (first, last) => {
    const app = openBin(entry, [BUDGET, GOAL]);
    await restore(app);
    await press(app, BUDGET_ASKS, first);
    await dialogNamed(GOAL_ASKS);
    noQuestion();
    await press(app, GOAL_ASKS, last);
    expect(await dialogNamed(TITLE)).toBeVisible();
    await press(app, TITLE, 'Restore anyway');
    expect(await screen.findByText('Entry restored')).toBeVisible();
  });
});
