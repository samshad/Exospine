import type { Statement } from '@/db';
import { entrySeed } from '@/db/testing';
import { budgetStatement, testBudget } from '@/db/testing/budget-fixture';
import { goalStatement, testGoal } from '@/db/testing/goal-fixture';
import { DEFAULT_ACCOUNT_ID, type GoalId } from '@/domain';
import { screen, waitFor, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { account, lunch, NOW } from './helpers/bin-app';
import { installmentLoanSeed, makeUneven } from './helpers/installment-seed';
import { type CountedApp as App, openCounted as open, twiceOnTheWay } from './helpers/press-once';

vi.mock('@/shared/lib/device-clock', async () =>
  (await import('@/test/mock-device-clock')).deviceClockMock(),
);

beforeEach(() => {
  vi.useFakeTimers({ shouldAdvanceTime: true, toFake: ['Date'] });
  vi.setSystemTime(NOW);
  window.sessionStorage.clear();
});
afterEach(() => {
  vi.useRealTimers();
});

const meals = testBudget({ id: 'b1' as never, name: 'Meals' });
const goal = testGoal({ id: 'g1' as GoalId, name: 'Holiday' });
const linked = {
  accountId: DEFAULT_ACCOUNT_ID,
  categoryId: 'cat-groceries' as never,
};
const two = (over: Parameters<typeof lunch>[1] = {}) =>
  entrySeed([
    lunch('e1', { ...linked, title: 'One', ...over }),
    lunch('e2', { ...linked, title: 'Two', ...over }),
  ]);
const SEED: Statement[] = [
  account('sav', 'Savings'),
  account('old', 'Old', true),
  {
    sql: `INSERT INTO books (id, name, kind, created_at, updated_at) VALUES ('biz', 'Acme', 'business', 0, 0)`,
  },
];

async function selectBoth({ user }: App) {
  await user.click(await screen.findByRole('checkbox', { name: 'Select One' }));
  await user.click(await screen.findByRole('checkbox', { name: 'Select Two' }));
}

/** Opens the dialog of a bulk action, picks `option` in `box`, and gives its button. */
async function inDialog(app: App, action: string, box: string, option: string, save: string) {
  await app.user.click(await app.press(action));
  const dialog = within(await screen.findByRole('dialog'));
  await app.user.click(dialog.getByRole('combobox', { name: box }));
  await app.user.click(await screen.findByRole('option', { name: option }));
  return dialog.getByRole('button', { name: save });
}

describe('Two quick presses on a bulk action write once', () => {
  it.each<[string, string, Statement[], string, (app: App) => Promise<HTMLElement>]>([
    [
      'Category',
      '/entries',
      two(),
      'UPDATE',
      async (app) => {
        await app.user.click(await app.press('Category'));
        const dialog = within(await screen.findByRole('dialog'));
        await app.user.click(dialog.getByRole('button', { name: 'Dining Out' }));
        return dialog.getByRole('button', { name: 'Change' });
      },
    ],
    [
      'Account',
      '/entries',
      two(),
      'UPDATE',
      (app) => inDialog(app, 'Account', 'Account', 'Savings · CAD', 'Move'),
    ],
    ['Book', '/entries', two(), 'UPDATE', (app) => inDialog(app, 'Book', 'Book', 'Acme', 'Move')],
    [
      'Copy to account',
      '/entries',
      two({ accountId: 'old' as never }),
      'INSERT',
      (app) => inDialog(app, 'Copy to account…', 'Account', 'Savings · CAD', 'Copy'),
    ],
    ['Delete', '/entries', two(), 'BIN', (app) => app.press('Delete')],
    [
      'Remove from this budget',
      '/entries?budget=b1',
      two({ manualBudgetId: 'b1' }),
      'UPDATE',
      (app) => app.press('Remove from this budget'),
    ],
    [
      'Remove from this goal',
      '/plan/goals/g1',
      two({ goalId: goal.id }),
      'UPDATE',
      (app) => app.press('Remove from this goal'),
    ],
  ])('%s', async (name, path, entries, event, find) => {
    const app = await open(path, [
      ...SEED,
      budgetStatement(meals),
      goalStatement(goal),
      ...entries,
    ]);
    await selectBoth(app);
    const button = await find(app);
    // No gap for Copy: its button is drawn disabled at once.
    await twiceOnTheWay(app, button, name === 'Copy to account' ? 0 : undefined);
    expect(await app.stored(event)).toBe(2);
  });
});

describe('Pay all due', () => {
  it('pressed twice at once pays once', async () => {
    const bill = (id: string, title: string, over: Parameters<typeof lunch>[1] = {}) =>
      lunch(id, {
        ...linked,
        title,
        status: 'scheduled',
        scheduleKind: 'upcoming',
        occurredOn: '2026-12-01' as never,
        dueOn: '2026-12-01' as never,
        ...over,
      });
    const gym = bill('e2', 'Gym', {
      scheduleKind: 'repeating',
      repeatEvery: 1,
      repeatUnit: 'monthly',
      seriesId: 's1',
      seriesOn: '2026-12-01' as never,
    });
    const app = await open('/entries/scheduled', entrySeed([bill('e1', 'Rent'), gym]));
    const button = await app.press('Pay all due');
    await waitFor(() => {
      expect(button).toBeEnabled();
    });
    // No gap: this button is drawn disabled at once.
    await twiceOnTheWay(app, button, 0);
    // Paid once, Gym leaves one next bill, and the run is told once.
    expect(await app.waiting()).toBe(1);
    expect(await app.stored('INSERT')).toBe(1);
    expect(screen.getAllByText('Paid 2 entries.')).toHaveLength(1);
  });
});

describe('Clear This Device', () => {
  it('pressed twice at once clears once', async () => {
    const app = await open('/settings', [
      {
        // Every clear stores this mark once, in its own write.
        sql: `CREATE TRIGGER see_clear AFTER INSERT ON device_preferences
          WHEN NEW.key = 'compactPending' BEGIN INSERT INTO seen VALUES ('CLEAR'); END`,
      },
    ]);
    await app.user.click(await app.press('Clear This Device'));
    await app.user.type(await screen.findByLabelText('Type CLEAR to confirm'), 'CLEAR');
    const button = await app.press('Clear This Device');
    await twiceOnTheWay(app, button);
    expect(await app.stored('CLEAR')).toBe(1);
  });
});

describe('Respread', () => {
  it('pressed twice at once writes one set', async () => {
    const app = await open('/plan/loans/l1', [...installmentLoanSeed(), makeUneven()]);
    const button = await app.press('Respread');
    await app.settle();
    await twiceOnTheWay(app, button);
    expect(await app.waiting()).toBe(4);
    expect(await app.stored('INSERT')).toBe(4);
    // Storage alone keeps it at one set too. Without the lock the second press is refused, aloud.
    expect(screen.getAllByText('Installments respread')).toHaveLength(1);
    expect(document.querySelectorAll('[data-sonner-toast]')).toHaveLength(1);
  });

  it('pressed again after the first set landed replaces it: one set is left', async () => {
    const app = await open('/plan/loans/l1', [...installmentLoanSeed(), makeUneven()]);
    const button = await app.press('Respread');
    await app.settle();
    await app.user.click(button);
    await app.settle();
    // An even set stays as it is, so the second press needs work too.
    await app.meanwhile([makeUneven()]);
    await app.user.click(button);
    await app.settle();
    expect(await app.stored('INSERT')).toBe(8);
    expect(await app.stored('DELETE')).toBe(8);
    expect(await app.waiting()).toBe(4);
  });
});
