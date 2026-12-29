/** "Restore all" says which links it could not keep (#700, slice D rows 14 and 17). */
import { deleteBundleStatements } from '@/db/repositories/recently-deleted-repository';
import { entrySeed } from '@/db/testing';
import { goalStatement } from '@/db/testing/goal-fixture';
import { type AccountId, buildDeleteBundle, type Entry, utcMillis } from '@/domain';
import { screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { account, entryTarget, NOW } from './helpers/bin-app';
import { KEPT_LINE, openKeptApp } from './helpers/kept-app';
import { item, links, ON_BUDGET, ON_GOAL, said, TRIP } from './helpers/lost-link-app';
import { startClock } from './helpers/schedule-app';

beforeEach(startClock);
afterEach(() => {
  vi.useRealTimers();
});

const GOAL_1 = '3 entries restored. The link to a goal was removed from 1 entry.';
const BOTH = `3 entries restored. The link to a budget was removed from 2 entries. The link to a goal was removed from 1 entry.`;
const ONE_KEPT =
  '1 entry stayed in Recently Deleted because it cannot be restored yet. Restore it on its own to see why.';

/** Stays in Recently Deleted: its Account is closed. */
const stays = item('z', { ...ON_GOAL, accountId: 'old' as AccountId });
const onGoal = [item('a', ON_GOAL), item('b'), item('c')];
/** The Budget of `a` and `b` is gone for good: it is never stored. */
const bothKinds = [item('a', ON_BUDGET), item('b', ON_BUDGET), item('c', ON_GOAL)];

/** Recently Deleted with `entries` in one delete action; the Goal is EUR now, the Entries CAD. */
async function openBin(entries: readonly Entry[]) {
  const app = await openKeptApp('/settings/recently-deleted', [
    account('old', 'Old', true),
    account('spare', 'Spare'),
    goalStatement({ ...TRIP, currency: 'EUR' as typeof TRIP.currency }),
    ...entrySeed(entries),
    ...deleteBundleStatements(
      buildDeleteBundle(entries.map(entryTarget), utcMillis(NOW - 1000), 'g'),
    ),
  ]);
  const all = await screen.findByRole('button', { name: 'Restore all' });
  await app.settle();
  return { ...app, restoreAll: () => app.user.click(all) };
}

const unlinked = (...ids: string[]) => ids.map((id) => ({ id, goal: null, budget: null }));

describe('Restore all with a lost link', () => {
  it.each([
    ['one Goal link', onGoal, GOAL_1],
    ['one Goal link beside a kept item', [...onGoal, stays], `${GOAL_1} ${ONE_KEPT}`],
    ['both kinds', bothKinds, BOTH],
    ['both kinds beside a kept item', [...bothKinds, stays], `${BOTH} ${ONE_KEPT}`],
  ])('%s: the whole message, once', async (_, entries, text) => {
    const app = await openBin(entries);
    await app.restoreAll();
    expect(await screen.findByText(text)).toBeVisible();
    await app.settle();
    expect(said()).toEqual([text]);
    expect(await links(app)).toEqual(unlinked('a', 'b', 'c'));
  });
});

describe('Restore all that waited to be saved', () => {
  async function kept(entries: readonly Entry[]) {
    const app = await openBin(entries);
    app.refuse();
    await app.restoreAll();
    await app.settle();
    expect(await screen.findByText(KEPT_LINE)).toBeVisible();
    expect(said()).toEqual([]);
    return app;
  }

  it('stays quiet when nothing was kept, though a link is lost', async () => {
    const app = await kept(onGoal);
    await app.mend();
    await app.settle();
    expect(await links(app)).toEqual(unlinked('a', 'b', 'c'));
    expect(app.unsaved()).toBe(0);
    expect(said()).toEqual([]);
  });

  it('speaks when items were kept, with the lost part first', async () => {
    const app = await kept([...onGoal, item('s', { accountId: 'spare' as AccountId })]);
    await app.meanwhile([{ sql: "UPDATE accounts SET is_closed = 1 WHERE id = 'spare'" }]);
    await app.mend();
    const text = `${GOAL_1} ${ONE_KEPT}`;
    expect(await screen.findByText(text)).toBeVisible();
    await app.settle();
    expect(said()).toEqual([text]);
    expect(await links(app)).toEqual(unlinked('a', 'b', 'c'));
  });
});
