import { type Statement, type StartupResult } from '@/db';
import { accountStatement, entrySeed, testAccount, testEntry } from '@/db/testing';
import { deleteGoalStatements } from '@/db/repositories/goal-delete-repository';
import { goalStatement, testGoal } from '@/db/testing/goal-fixture';
import { type AccountId, type GoalId, utcMillis } from '@/domain';
import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { memoryStart, ONBOARDED, renderApp } from './helpers/render-app';

beforeEach(() => {
  vi.useFakeTimers({ shouldAdvanceTime: true, toFake: ['Date'] });
  vi.setSystemTime(new Date('2026-12-12T15:00:00Z'));
});
afterEach(() => {
  vi.useRealTimers();
});

const gid = (id: string) => id as GoalId;
const HOLIDAY = testGoal({ id: gid('g-trip'), name: 'Holiday' });
const ALL = [
  HOLIDAY,
  testGoal({ id: gid('g-car'), name: 'New car', sortOrder: 1 }),
  testGoal({ id: gid('g-old'), name: 'Old goal', sortOrder: 2, isArchived: true }),
  testGoal({ id: gid('g-usd'), name: 'US trip', sortOrder: 3, currency: 'USD' as never }),
].map(goalStatement);

async function open(path: string, seed: readonly Statement[] = ALL) {
  const opened: Extract<StartupResult, { kind: 'ready' }>['database'][] = [];
  const base = memoryStart([...ONBOARDED, ...seed]);
  renderApp({
    path,
    start: async () => {
      const result = await base();
      if (result.kind === 'ready') opened.push(result.database);
      return result;
    },
  });
  const user = userEvent.setup({ advanceTimers: vi.advanceTimersByTime });
  const dialog = await screen.findByRole('dialog', { name: /^(New|Edit) entry$/ });
  await within(dialog).findByLabelText('Amount');
  const links = () =>
    opened[0]?.client.query<{ goal_id: string | null }>('SELECT goal_id FROM entries') ??
    Promise.resolve([]);
  return { user, dialog, links };
}

describe('Goal links in the Entry editor', () => {
  it('shows no Goal section when no Goal fits the currency (story 49)', async () => {
    const { dialog } = await open('/entries/new', [goalStatement(ALL_USD_ONLY)]);
    expect(within(dialog).queryByRole('combobox', { name: 'Goal' })).toBeNull();
  });

  it('lists only open Goals in the Entry currency, "No goal" first (story 49)', async () => {
    const { user, dialog } = await open('/entries/new');
    const picker = await within(dialog).findByRole('combobox', { name: 'Goal' });
    expect(picker).toHaveTextContent('No goal');
    await user.click(picker);
    expect(screen.getAllByRole('option').map((o) => o.textContent)).toEqual([
      'No goal',
      'Holiday',
      'New car',
    ]);
  });

  it('links a Goal, names it in a chip and saves it (story 50)', async () => {
    const { user, dialog, links } = await open('/entries/new');
    await user.type(within(dialog).getByLabelText('Amount'), '10');
    await user.click(within(dialog).getByRole('button', { name: 'Groceries' }));
    expect(within(dialog).queryByText('Taking out of: Holiday')).toBeNull();
    await user.click(await within(dialog).findByRole('combobox', { name: 'Goal' }));
    await user.click(await screen.findByRole('option', { name: 'Holiday' }));
    expect(within(dialog).getByText('Taking out of: Holiday')).toBeVisible();
    await user.click(within(dialog).getByRole('button', { name: 'Save' }));
    await waitFor(async () => {
      expect(await links()).toEqual([{ goal_id: 'g-trip' }]);
    });
  });

  it('keeps showing a linked archived Goal on a stored Entry (story 49)', async () => {
    const stored = testEntry({ goalId: 'g-old' });
    const { user, dialog } = await open(`/entries/${stored.id}`, [...ALL, ...entrySeed([stored])]);
    const picker = await within(dialog).findByRole('combobox', { name: 'Goal' });
    expect(picker).toHaveTextContent('Old goal');
    expect(within(dialog).getByText('Taking out of: Old goal')).toBeVisible();
    await user.click(picker);
    expect(screen.getAllByRole('option').map((o) => o.textContent)).toEqual([
      'No goal',
      'Old goal',
      'Holiday',
      'New car',
    ]);
  });

  it('reads a link that names no Goal as "No goal" and saves it as none (C4 fix)', async () => {
    const stored = testEntry({ goalId: 'g-gone' });
    const { user, dialog, links } = await open(`/entries/${stored.id}`, [
      ...ALL,
      ...entrySeed([stored]),
    ]);
    expect(await within(dialog).findByRole('combobox', { name: 'Goal' })).toHaveTextContent(
      'No goal',
    );
    expect(within(dialog).queryByText(/Taking out of/)).toBeNull();
    await user.click(within(dialog).getByRole('button', { name: 'Save' }));
    await waitFor(async () => {
      expect(await links()).toEqual([{ goal_id: null }]);
    });
  });

  it('saves a link that names no Goal as none when no Goal exists (C4 fix)', async () => {
    const stored = testEntry({ goalId: 'g-gone' });
    const { user, dialog, links } = await open(`/entries/${stored.id}`, entrySeed([stored]));
    expect(within(dialog).queryByRole('combobox', { name: 'Goal' })).toBeNull();
    await user.click(within(dialog).getByRole('button', { name: 'Save' }));
    await waitFor(async () => {
      expect(await links()).toEqual([{ goal_id: null }]);
    });
  });

  it('keeps the link to a Goal in Recently Deleted on save (C4)', async () => {
    const binned = testGoal({ id: gid('g-bin'), name: 'Binned', sortOrder: 4 });
    const stored = testEntry({ goalId: 'g-bin' });
    const { user, dialog, links } = await open(`/entries/${stored.id}`, [
      ...ALL,
      goalStatement(binned),
      ...deleteGoalStatements(binned, [], utcMillis(Date.parse('2026-12-10T00:00:00Z')), 'del'),
      ...entrySeed([stored]),
    ]);
    await within(dialog).findByRole('combobox', { name: 'Goal' });
    await user.type(within(dialog).getByLabelText('Title (optional)'), 'x');
    await user.click(within(dialog).getByRole('button', { name: 'Save' }));
    await waitFor(async () => {
      expect(await links()).toEqual([{ goal_id: 'g-bin' }]);
    });
  });

  it('shows the Goal picker on a Transfer and writes the link on both halves (story 49)', async () => {
    const seed = [
      ...ALL,
      accountStatement(testAccount({ id: 'chq' as AccountId, name: 'Chequing' })),
    ];
    const { user, dialog, links } = await open('/entries/new?mode=transfer&from=chq', seed);
    await user.click(await within(dialog).findByRole('combobox', { name: 'Goal' }));
    await user.click(await screen.findByRole('option', { name: 'New car' }));
    expect(within(dialog).getByRole('combobox', { name: 'Goal' })).toHaveTextContent('New car');
    await user.type(within(dialog).getByLabelText('Amount'), '10');
    await user.click(await within(dialog).findByRole('combobox', { name: 'To' }));
    await user.click(await screen.findByRole('option', { name: /Cash/ }));
    await user.click(within(dialog).getByRole('button', { name: 'Save' }));
    await waitFor(async () => {
      expect(await links()).toEqual([{ goal_id: 'g-car' }, { goal_id: 'g-car' }]);
    });
  });
});

const ALL_USD_ONLY = testGoal({ id: gid('g-usd'), name: 'US trip', currency: 'USD' as never });
