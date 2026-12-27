/** An Account, Budget or Goal form, new and edit, while the Save Tracker keeps its save (#700). */
import type { AccountId, BudgetId, GoalId } from '@/domain';
import { accountStatement, testAccount } from '@/db/testing';
import { budgetStatement, testBudget } from '@/db/testing/budget-fixture';
import { goalStatement, testGoal } from '@/db/testing/goal-fixture';
import { SAVED_TEXT } from '@/shared/lib/common-texts';
import { saveFailedText } from '@/shared/lib/manage-row-texts';
import { screen, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { openKeptApp } from './helpers/kept-app';
import { startClock } from './helpers/schedule-app';

type App = Awaited<ReturnType<typeof openKeptApp>>;
let opened: App | undefined;
beforeEach(startClock);
afterEach(() => {
  opened?.stop();
  opened = undefined;
  vi.useRealTimers();
});

const ACCOUNTS = `SELECT name, currency FROM accounts WHERE is_default = 0`;
const CORRECTIONS = `SELECT a.name, e.kind, e.direction, e.amount, e.currency, e.occurred_on
  FROM entries e JOIN accounts a ON a.id = e.account_id`;
const BUDGETS = 'SELECT name, amount, currency FROM budgets';

const account = (name: string) => ({ name, currency: 'CAD' });
const correction = {
  name: 'Travel',
  kind: 'balance-correction',
  direction: 'inflow',
  amount: 5000,
  currency: 'CAD',
  occurred_on: '2026-12-12',
};
const budget = (name: string) => ({ name, amount: 5000, currency: 'CAD' });

const FORMS = [
  {
    form: 'Add account',
    path: '/accounts/new',
    field: 'Name',
    typed: 'Travel',
    amount: 'Current balance (optional)',
    stored: [
      [ACCOUNTS, [account('Travel')]],
      [CORRECTIONS, [correction]],
    ],
    seed: [],
  },
  {
    form: 'Edit account',
    path: '/accounts/trip/edit',
    field: 'Name',
    typed: 'Travel',
    amount: null,
    stored: [[ACCOUNTS, [account('Travel')]]],
    seed: [accountStatement(testAccount({ id: 'trip' as AccountId, name: 'Trip' }))],
  },
  {
    form: 'New budget',
    path: '/plan/budgets/new',
    field: 'Budget name',
    typed: 'Travel',
    amount: 'Amount',
    stored: [[BUDGETS, [budget('Travel')]]],
    seed: [],
  },
  {
    form: 'Edit budget',
    path: '/plan/budgets/trip/edit',
    field: 'Budget name',
    typed: 'Travel',
    amount: null,
    stored: [[BUDGETS, [{ ...budget('Travel'), amount: 60000 }]]],
    seed: [budgetStatement(testBudget({ id: 'trip' as BudgetId, name: 'Trip' }))],
  },
  {
    form: 'Edit goal',
    path: '/plan/goals/trip/edit',
    field: 'Goal name',
    typed: 'Travel',
    amount: null,
    stored: [
      ['SELECT name, target_amount FROM goals', [{ name: 'Travel', target_amount: 100000 }]],
    ],
    seed: [goalStatement(testGoal({ id: 'trip' as GoalId, name: 'Trip' }))],
  },
] as const;

describe.each(FORMS)('$form, saved while storage refuses', (at) => {
  const editor = () => screen.queryByRole('dialog', { name: at.form });
  const inside = () => within(screen.getByRole('dialog', { name: at.form }));
  const button = (name: string) => inside().getByRole('button', { name });
  const field = () => inside().getByLabelText<HTMLInputElement>(at.field);

  const open = async () => {
    const app = await openKeptApp('/accounts', at.seed);
    opened = app;
    await screen.findByRole('navigation', { name: 'Workspaces' });
    await app.go(at.path);
    await screen.findByRole('dialog', { name: at.form });
    await app.user.clear(await inside().findByLabelText(at.field));
    await app.user.type(field(), at.typed);
    if (at.amount !== null) await app.user.type(inside().getByLabelText(at.amount), '50');
    return app;
  };
  const saveRefused = async () => {
    const app = await open();
    app.refuse();
    await app.user.click(button('Save'));
    await app.settle();
    return app;
  };
  const expectStoredOnce = async (app: App) => {
    for (const [sql, rows] of at.stored) expect(await app.query(sql)).toEqual(rows);
    expect(app.unsaved()).toBe(0);
    expect(screen.getAllByText(SAVED_TEXT)).toHaveLength(1);
  };

  it('is locked while it waits, also for the keyboard, then closes and is stored once', async () => {
    const app = await saveRefused();
    expect(field()).toBeDisabled();
    expect(button('Save')).toBeDisabled();
    expect(button('Cancel')).toBeEnabled();
    for (const name of ['Delete', 'Archive']) {
      const writes = inside().queryByRole('button', { name });
      if (writes !== null) expect(writes).toBeDisabled();
    }
    expect(screen.queryByText(SAVED_TEXT)).toBeNull();
    await app.user.keyboard('{Enter}');
    await app.settle();
    expect(app.unsaved()).toBe(1);

    await app.mend();
    expect(editor()).toBeNull();
    await expectStoredOnce(app);
  });

  it.each(['Cancel', 'Escape'])('%s while it waits asks nothing, and it is saved', async (by) => {
    const app = await saveRefused();
    if (by === 'Cancel') await app.user.click(button('Cancel'));
    else await app.user.keyboard('{Escape}');
    await app.settle();
    expect(screen.queryByRole('dialog', { name: 'Discard changes?' })).toBeNull();
    expect(editor()).toBeNull();
    await app.mend();
    await expectStoredOnce(app);
  });

  /** A write that puts a row on a deleted Account is refused, not kept. */
  const refuseForGood = async (app: App) => {
    await app.meanwhile([
      {
        sql: `INSERT INTO delete_markers (id, table_name, row_id, deleted_at, created_at, updated_at)
          VALUES ('gone', 'accounts', 'no-more', 1, 1, 1)`,
      },
    ]);
    app.changeWithin({
      sql: `INSERT INTO entries (id, account_id, direction, amount, currency, occurred_on,
          created_at, updated_at)
        VALUES ('bad', 'no-more', 'expense', 1, 'CAD', '2026-01-01', 1, 1)`,
    });
  };

  it('takes nothing more while the first try runs, for it would be lost', async () => {
    const app = await open();
    const fail = app.holdThenFail();
    await app.user.click(button('Save'));
    await app.settle();
    expect(field()).toBeDisabled();
    fail();
    await app.settle();
    expect(field()).toBeDisabled();
    await app.mend();
    await expectStoredOnce(app);
  });

  it('refused at once: told once, and what was typed stays', async () => {
    const app = await open();
    await refuseForGood(app);
    await app.user.click(button('Save'));
    await app.settle();
    expect(screen.getAllByText(saveFailedText(at.typed))).toHaveLength(1);
    expect(app.unsaved()).toBe(0);
    expect(field()).toBeEnabled();
    expect(field()).toHaveValue(at.typed);
  });

  it('refused for good: on again with what was typed, and a second Save stores it', async () => {
    const app = await saveRefused();
    await refuseForGood(app);
    await app.retry();
    expect(app.unsaved()).toBe(0);
    expect(field()).toBeEnabled();
    expect(field()).toHaveValue(at.typed);
    expect(button('Save')).toBeEnabled();
    expect(screen.queryByText(SAVED_TEXT)).toBeNull();

    app.work();
    await app.user.click(button('Save'));
    await app.settle();
    expect(editor()).toBeNull();
    await expectStoredOnce(app);
  });
});

describe('"Add anyway" after the question about the same name', () => {
  it('waits the same way, then closes and says "Saved." once', async () => {
    const app = await openKeptApp('/accounts', [
      accountStatement(testAccount({ id: 'trip' as AccountId, name: 'Travel' })),
    ]);
    opened = app;
    await screen.findByRole('navigation', { name: 'Workspaces' });
    await app.go('/accounts/new');
    const inside = () => within(screen.getByRole('dialog', { name: 'Add account' }));
    await screen.findByRole('dialog', { name: 'Add account' });
    await app.user.type(await inside().findByLabelText('Name'), 'Travel');
    await app.user.click(inside().getByRole('button', { name: 'Save' }));
    app.refuse();
    await app.user.click(await screen.findByRole('button', { name: 'Add anyway' }));
    await app.settle();
    expect(inside().getByLabelText('Name')).toBeDisabled();
    expect(inside().getByRole('button', { name: 'Cancel' })).toBeEnabled();

    await app.mend();
    expect(screen.queryByRole('dialog', { name: 'Add account' })).toBeNull();
    expect(await app.query(ACCOUNTS)).toEqual([account('Travel'), account('Travel')]);
    expect(screen.getAllByText(SAVED_TEXT)).toHaveLength(1);
  });
});
