import type { Statement } from '@/db';
import { deleteBundleStatements } from '@/db/repositories/recently-deleted-repository';
import { entrySeed } from '@/db/testing';
import { budgetStatement, testBudget } from '@/db/testing/budget-fixture';
import { goalStatement, testGoal } from '@/db/testing/goal-fixture';
import {
  buildDeleteBundle,
  DEFAULT_ACCOUNT_ID,
  type DeleteTarget,
  type Entry,
  utcMillis,
} from '@/domain';
import { screen, waitFor, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { account, entryTarget, itemRow, lunch, NOW } from './helpers/bin-app';
import { openKeptApp } from './helpers/kept-app';

vi.mock('@/shared/lib/device-clock', async () =>
  (await import('@/test/mock-device-clock')).deviceClockMock(),
);

beforeEach(() => {
  vi.useFakeTimers({ shouldAdvanceTime: true, toFake: ['Date'] });
  vi.setSystemTime(NOW);
});
afterEach(() => {
  vi.useRealTimers();
});

const UNCHECKED =
  'Could not check whether this was restored. Look in Recently Deleted before you try again.';
/** The read after the write of a Restore. */
const LEFT_BIN = 'SELECT 1 FROM json_each(?) k CROSS JOIN recently_deleted';

const goal = testGoal({ name: 'Trip' });
const budget = testBudget({ name: 'Food' });
const inBin = (group: string, ...targets: DeleteTarget[]): Statement[] =>
  deleteBundleStatements(buildDeleteBundle(targets, utcMillis(NOW - 1000), group));
const closeAccount = (id: string): Statement => ({
  sql: 'UPDATE accounts SET is_closed = 1 WHERE id = ?',
  params: [id],
});

/** Recently Deleted with `entries` in one delete action, beside an open Account "Spare" and a closed "Old". */
async function openBin(...entries: Entry[]) {
  const app = await openKeptApp('/settings/recently-deleted', [
    account('old', 'Old', true),
    account('spare', 'Spare'),
    goalStatement(goal),
    budgetStatement(budget),
    ...entrySeed(entries),
    ...inBin('g', ...entries.map(entryTarget)),
  ]);
  await itemRow(entries[0]?.title ?? '');
  await app.settle();
  const press = async (title: string) =>
    app.user.click(within(await itemRow(title)).getByRole('button', { name: 'Restore' }));
  const count = async (sql: string) => (await app.query(sql)).length;
  return {
    ...app,
    press,
    live: () => count('SELECT 1 FROM entries'),
    stayed: () => count("SELECT 1 FROM recently_deleted WHERE item_type = 'entry'"),
  };
}

describe('a Restore that waited to be saved is refused with a toast', () => {
  it('when the picked Account was closed meanwhile', async () => {
    const app = await openBin(lunch('e1', { accountId: 'old' as never }));
    app.refuse();
    await app.press('Lunch e1');
    const dialog = within(await screen.findByRole('dialog', { name: 'Account is closed' }));
    await app.user.click(dialog.getByRole('button', { name: 'Restore' }));
    await waitFor(() => {
      expect(app.unsaved()).toBe(1);
    });
    await app.meanwhile([closeAccount(DEFAULT_ACCOUNT_ID)]);
    await app.mend();
    expect(
      await screen.findByText(
        'Could not restore: the account you picked is closed now. Restore the entry again and pick another.',
      ),
    ).toBeVisible();
    expect(screen.queryByRole('dialog')).toBeNull();
    expect([await app.live(), await app.stayed()]).toEqual([0, 1]);
  });

  it.each<[string, Partial<Entry>, Statement[], string]>([
    [
      'its own Account was closed',
      {},
      [closeAccount(DEFAULT_ACCOUNT_ID)],
      'Could not restore: the account of this entry is closed now. Restore the entry again and pick another account.',
    ],
    [
      'its Goal went to Recently Deleted',
      { goalId: goal.id },
      inBin('goal', { type: 'goal', goal, entries: [] }),
      'Could not restore: the goal is in Recently Deleted. Restore the entry again to choose.',
    ],
    [
      'its Budget went to Recently Deleted',
      { manualBudgetId: budget.id },
      inBin('budget', {
        type: 'budget',
        budget,
        limits: [],
        manualEntryIds: [],
        excludedEntryIds: [],
      }),
      'Could not restore: the budget is in Recently Deleted. Restore the entry again to choose.',
    ],
  ])('when %s meanwhile', async (_, over, meanwhile, text) => {
    const app = await openBin(lunch('e1', over));
    app.refuse();
    await app.press('Lunch e1');
    await app.settle();
    expect(app.unsaved()).toBe(1);
    await app.meanwhile(meanwhile);
    await app.mend();
    expect(await screen.findByText(text)).toBeVisible();
    expect([await app.live(), await app.stayed()]).toEqual([0, 1]);
  });

  it('also when the page was left before the answer came', async () => {
    const app = await openBin(lunch('e1'));
    app.refuse();
    await app.press('Lunch e1');
    await app.settle();
    await app.go('/settings');
    expect(screen.queryByRole('listitem', { name: 'Lunch e1' })).toBeNull();
    await app.meanwhile([closeAccount(DEFAULT_ACCOUNT_ID)]);
    await app.mend();
    expect(await screen.findByText(/the account of this entry is closed now/)).toBeVisible();
    expect(await app.stayed()).toBe(1);
  });

  it('"Restore all": the rest lands, and the toast has the new count', async () => {
    const app = await openBin(lunch('e1'), lunch('e2', { accountId: 'spare' as never }));
    app.refuse();
    await app.user.click(await screen.findByRole('button', { name: 'Restore all' }));
    await app.settle();
    await app.meanwhile([closeAccount('spare')]);
    await app.mend();
    expect(
      await screen.findByText(
        '1 entry restored. 1 entry stayed in Recently Deleted because it cannot be restored yet. Restore it on its own to see why.',
      ),
    ).toBeVisible();
    expect([await app.live(), await app.stayed()]).toEqual([1, 1]);
  });
});

describe('a Restore that nobody could check says so', () => {
  it('to the person who waits on it', async () => {
    const app = await openBin(lunch('e1'));
    app.failNext(3, LEFT_BIN);
    await app.press('Lunch e1');
    expect(await screen.findByText(UNCHECKED, {}, { timeout: 4000 })).toBeVisible();
    expect(screen.queryByText('Entry restored')).toBeNull();
    expect(await app.live()).toBe(1);
  });

  it('late too, once', async () => {
    const app = await openBin(lunch('e1'));
    app.refuse();
    await app.press('Lunch e1');
    await app.settle();
    app.failNext(3, LEFT_BIN);
    await app.mend();
    expect(await screen.findByText(UNCHECKED, {}, { timeout: 4000 })).toBeVisible();
    await app.finish();
    await app.settle();
    expect(screen.getAllByText(UNCHECKED)).toHaveLength(1);
    expect(await app.live()).toBe(1);
  });
});
