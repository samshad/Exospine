import type { SqlValue, Statement, StartupResult } from '@/db';
import { accountStatement, entrySeed, testAccount, testEntry } from '@/db/testing';
import { goalStatement, testGoal } from '@/db/testing/goal-fixture';
import type {
  AccountId,
  CivilDate,
  CurrencyCode,
  EntryId,
  Goal,
  GoalId,
  MinorUnits,
} from '@/domain';
import { act, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { memoryStart, ONBOARDED, renderApp } from './helpers/render-app';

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

const SAVINGS = accountStatement(
  testAccount({ id: 'sav' as AccountId, name: 'Savings', sortOrder: 6 }),
);
const NO_INCOME = {
  sql: "UPDATE categories SET is_archived = 1 WHERE kind = 'income'",
  params: [],
};
const deposit = (cents: number) =>
  testEntry({
    id: 'dep-1' as EntryId,
    goalId: 'g1',
    direction: 'inflow',
    categoryId: null,
    occurredOn: '2026-12-05' as CivilDate,
    amount: cents as MinorUnits,
  });

function open(path: string, goal: Partial<Goal> = {}, extra: readonly Statement[] = []) {
  const opened: Extract<StartupResult, { kind: 'ready' }>['database'][] = [];
  const base = memoryStart([
    ...ONBOARDED,
    goalStatement(testGoal({ id: 'g1' as GoalId, name: 'Trip', ...goal })),
    ...extra,
  ]);
  const start = async () => {
    const result = await base();
    if (result.kind === 'ready') opened.push(result.database);
    return result;
  };
  const view = renderApp({ path, from: '/plan/goals', start });
  const c = {
    query: async <T extends Record<string, SqlValue>>(sql: string) =>
      (await opened[0]?.client.query<T>(sql)) ?? [],
  };
  return { ...view, c, user: userEvent.setup({ advanceTimers: vi.advanceTimersByTime }) };
}
type User = ReturnType<typeof userEvent.setup>;

const dialog = () => screen.findByRole('dialog', { name: 'Recurring contribution' });
const save = (d: HTMLElement) => within(d).getByRole('button', { name: /^Save$/ });
async function openFromGoal(user: User) {
  await user.click(await screen.findByRole('button', { name: 'Recurring contribution' }));
  return dialog();
}
async function choose(user: User, d: HTMLElement, label: string, option: string) {
  await user.click(within(d).getByRole('combobox', { name: label }));
  await user.click(await screen.findByRole('option', { name: new RegExp(option) }));
}
async function amount(user: User, d: HTMLElement, text: string) {
  await user.type(within(d).getByLabelText('Amount per contribution'), text);
}

describe('Recurring contribution dialog (stories 29, 36 to 41)', () => {
  it('opens from the empty Goal page as a Transfer with the note and Save disabled', async () => {
    const { user } = open('/plan/goals/g1', {}, [SAVINGS]);
    const d = await openFromGoal(user);
    expect(await within(d).findByText(/^Trip · .* left$/)).toBeVisible();
    expect(within(d).getByRole('radio', { name: 'Transfer' })).toBeChecked();
    expect(within(d).getByRole('combobox', { name: 'From' })).toHaveTextContent('Cash');
    expect(within(d).getByRole('combobox', { name: 'Repeats' })).toHaveTextContent('Monthly');
    expect(within(d).getByLabelText('First contribution')).toBeVisible();
    expect(save(d)).toBeDisabled();
  });

  it('saves a Repeating Transfer linked to the Goal, toasts and closes', async () => {
    const { user, c } = open('/plan/goals/g1', {}, [SAVINGS]);
    const d = await openFromGoal(user);
    await choose(user, d, 'To', 'Savings');
    await amount(user, d, '100');
    expect(save(d)).toBeEnabled();
    await user.click(save(d));
    expect(await screen.findByText('Recurring contribution saved')).toBeVisible();
    await waitFor(() => {
      expect(screen.queryByRole('dialog', { name: 'Recurring contribution' })).toBeNull();
    });
    const rows = await c.query<Record<string, SqlValue>>(
      `SELECT occurred_on, direction, account_id, amount, repeat_unit FROM entries
        WHERE goal_id = 'g1' ORDER BY occurred_on, direction DESC`,
    );
    // The two halves, plus the next occurrence, as the first one is due today.
    const half = (occurred_on: string, direction: string, account_id: string) => ({
      occurred_on,
      direction,
      account_id,
      amount: 10000,
      repeat_unit: 'monthly',
    });
    expect(rows).toEqual([
      half('2026-12-12', 'outflow', 'default'),
      half('2026-12-12', 'inflow', 'sav'),
      half('2027-01-12', 'outflow', 'default'),
      half('2027-01-12', 'inflow', 'sav'),
    ]);
  });

  it.each([
    ['4', 25000],
    ['3', 33334],
  ])('splits what is left over %s contributions, the count whole, 1 to 3660', async (n, each) => {
    const { user, c } = open('/plan/goals/g1', {}, [SAVINGS]);
    const d = await openFromGoal(user);
    await choose(user, d, 'To', 'Savings');
    await user.click(within(d).getByRole('radio', { name: "Split what's left" }));
    const count = within(d).getByLabelText('Number of contributions');
    expect(save(d)).toBeDisabled();
    await user.type(count, '0');
    expect(count).toHaveValue('');
    await user.type(count, `${n}x`);
    expect(count).toHaveValue(n);
    expect(save(d)).toBeEnabled();
    await user.clear(count);
    await user.type(count, '99999');
    expect(count).toHaveValue('3660');
    await user.clear(count);
    await user.type(count, n);
    await user.click(save(d));
    expect(await screen.findByText('Recurring contribution saved')).toBeVisible();
    const rows = await c.query<{ amount: number }>(
      "SELECT amount FROM entries WHERE goal_id = 'g1'",
    );
    expect(rows.map((row) => row.amount)).toEqual([each, each, each, each]);
  });

  it('keeps Save off for a zero amount', async () => {
    const { user } = open('/plan/goals/g1', {}, [SAVINGS]);
    const d = await openFromGoal(user);
    await choose(user, d, 'To', 'Savings');
    await amount(user, d, '0');
    expect(save(d)).toBeDisabled();
  });

  it('saves an Income contribution with an income Category', async () => {
    const { user, c } = open('/plan/goals/g1');
    const d = await openFromGoal(user);
    await user.click(within(d).getByRole('radio', { name: 'Income' }));
    expect(within(d).getByRole('combobox', { name: 'Account' })).toHaveTextContent('Cash');
    expect(save(d)).toBeDisabled();
    await user.click(within(d).getByRole('button', { name: 'Salary' }));
    await amount(user, d, '50');
    await user.click(save(d));
    expect(await screen.findByText('Recurring contribution saved')).toBeVisible();
    const rows = await c.query<Record<string, SqlValue>>(
      `SELECT e.direction, e.amount, c.name AS category FROM entries e
        JOIN categories c ON c.id = e.category_id WHERE e.goal_id = 'g1'`,
    );
    // The first one, due today, and the next occurrence.
    const income = { direction: 'inflow', amount: 5000, category: 'Salary' };
    expect(rows).toEqual([income, income]);
  });

  it('says so when no Account uses the Goal currency and disables everything (story 40)', async () => {
    const { user } = open('/plan/goals/g1', { currency: 'EUR' as CurrencyCode });
    const d = await openFromGoal(user);
    const note = "No open Account uses EUR, this Goal's currency. Open or add one to set this up.";
    expect(within(d).getByText(note)).toBeVisible();
    expect(within(d).getByRole('combobox', { name: 'From' })).toBeDisabled();
    expect(save(d)).toBeDisabled();
    await user.click(within(d).getByRole('radio', { name: 'Income' }));
    expect(within(d).getByText(note)).toBeVisible();
    expect(save(d)).toBeDisabled();
  });

  it('says so when there is no income Category, with Save disabled (text 10)', async () => {
    const { user } = open('/plan/goals/g1', {}, [NO_INCOME]);
    const d = await openFromGoal(user);
    await user.click(within(d).getByRole('radio', { name: 'Income' }));
    expect(
      within(d).getByText('No income Category yet. Add one in Categories to set this up.'),
    ).toBeVisible();
    expect(save(d)).toBeDisabled();
  });

  it('says the Goal is already reached and cannot be saved', async () => {
    const { user } = open('/plan/goals/g1/edit', {}, entrySeed([deposit(100000)]));
    await user.click(await screen.findByRole('button', { name: 'Recurring contribution' }));
    const d = await dialog();
    expect(await within(d).findByText('This Goal is already reached.')).toBeVisible();
    expect(save(d)).toBeDisabled();
  });

  it('Cancel closes without saving', async () => {
    const { user, c } = open('/plan/goals/g1', {}, [SAVINGS]);
    const d = await openFromGoal(user);
    await user.click(within(d).getByRole('button', { name: 'Cancel' }));
    await waitFor(() => {
      expect(screen.queryByRole('dialog', { name: 'Recurring contribution' })).toBeNull();
    });
    expect(await c.query("SELECT id FROM entries WHERE goal_id = 'g1'")).toHaveLength(0);
  });
});

describe('Recurring contribution from the Goal editor (B25)', () => {
  it('opens over the Goal page once, and a clean editor only', async () => {
    const { user } = open('/plan/goals/g1/edit');
    const button = await screen.findByRole('button', { name: 'Recurring contribution' });
    await waitFor(() => {
      expect(button).toBeEnabled();
    });
    await user.type(screen.getByLabelText('Goal name'), 'x');
    expect(button).toBeDisabled();
    await user.clear(screen.getByLabelText('Goal name'));
    await user.type(screen.getByLabelText('Goal name'), 'Trip');
    expect(button).toBeEnabled();
    await user.click(button);
    const d = await dialog();
    expect(await screen.findByRole('heading', { name: 'Trip', hidden: true })).toBeVisible();
    await user.click(within(d).getByRole('button', { name: 'Cancel' }));
    await waitFor(() => {
      expect(screen.queryByRole('dialog')).toBeNull();
    });
  });

  it('replaces the editor, so Back goes where it was opened from and nothing reopens', async () => {
    const { user, router } = open('/plan/goals/g1');
    await user.click(await screen.findByRole('link', { name: 'Edit' }));
    const editor = await screen.findByRole('dialog', { name: 'Edit goal' });
    const button = within(editor).getByRole('button', { name: 'Recurring contribution' });
    await waitFor(() => {
      expect(button).toBeEnabled();
    });
    await user.click(button);
    const d = await dialog();
    expect(router.state.location.pathname).toBe('/plan/goals/g1');
    expect(router.state.location.state).toBeNull();
    expect(screen.queryByRole('dialog', { name: 'Edit goal' })).toBeNull();
    await user.click(within(d).getByRole('button', { name: 'Cancel' }));
    await waitFor(() => {
      expect(screen.queryByRole('dialog')).toBeNull();
    });
    // Opened from the Goal page, so Back lands on the Goal page again, with no editor or dialog.
    await act(() => router.navigate(-1));
    expect(router.state.location.pathname).toBe('/plan/goals/g1');
    expect(await screen.findByRole('heading', { name: 'Trip' })).toBeVisible();
    expect(screen.queryByRole('dialog')).toBeNull();
    await act(() => router.navigate(-1));
    expect(router.state.location.pathname).toBe('/plan/goals');
  });
});
