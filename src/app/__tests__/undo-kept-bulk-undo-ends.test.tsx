/** When the hold of a bulk Undo begins and ends, and what waits beside it (#700). */
import { heldEntries } from '@/components/domain/held-entries';
import { accountStatement, entrySeed, testAccount, testEntry, testTransfer } from '@/db/testing';
import { goalStatement, testGoal } from '@/db/testing/goal-fixture';
import { type AccountId, DEFAULT_ACCOUNT_ID, type EntryId, type GoalId } from '@/domain';
import { screen } from '@testing-library/react';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';

import { ACTIONS, stored, undoKept } from './helpers/bulk-undo';
import { openKeptApp } from './helpers/kept-app';
import { startClock } from './helpers/schedule-app';

let opened: { readonly stop: () => void } | undefined;
beforeEach(startClock);
afterEach(() => {
  opened?.stop();
  opened = undefined;
  vi.useRealTimers();
});

const held = (id: string) => heldEntries.holdsAny([id as EntryId]);

async function categoryUndoKept() {
  const app = await undoKept('category');
  opened = app;
  return app;
}

it('free once the Undo is stored', async () => {
  const app = await categoryUndoKept();
  expect(held('w1')).toBe(true);
  await app.mend();
  expect(held('w1')).toBe(false);
});

it('the Undo is refused at the press, as the Entry changed since: free at once', async () => {
  const app = await openKeptApp('/entries', entrySeed([testEntry({ title: 'Rent' })]));
  opened = app;
  await app.user.click(await screen.findByRole('checkbox', { name: 'Select Rent' }));
  await ACTIONS.category.run(app);
  const undo = await screen.findByRole('button', { name: 'Undo' });
  await app.settle();
  const [row] = await app.query<{ id: string }>('SELECT id FROM entries');
  await app.meanwhile([{ sql: "UPDATE entries SET title = 'x', updated_at = updated_at + 1" }]);
  await app.user.click(undo);
  await app.settle();
  expect(app.unsaved()).toBe(0);
  expect(held(row?.id ?? '')).toBe(false);
});

it('"Use here" in another tab frees it', async () => {
  const app = await categoryUndoKept();
  app.stop();
  await app.settle();
  expect(held('w1')).toBe(false);
});

it('a Clear or a Restore, which drops what waits, frees it', async () => {
  const app = await categoryUndoKept();
  expect(held('w1')).toBe(true);
  app.reset();
  await app.settle();
  expect(held('w1')).toBe(false);
});

it('one half of a Transfer is removed from its Goal: the Undo holds both', async () => {
  const app = await openKeptApp('/plan/goals/g1', [
    accountStatement(testAccount({ id: 'sav' as AccountId, name: 'Savings' })),
    ...entrySeed(testTransfer('mv', 'sav' as AccountId, DEFAULT_ACCOUNT_ID, { goalId: 'g1' })),
    goalStatement(testGoal({ id: 'g1' as GoalId, name: 'Trip' })),
  ]);
  opened = app;
  const [half] = await screen.findAllByRole('checkbox', { name: /^Select / });
  if (half === undefined) throw new Error('nothing to tick');
  await app.user.click(half);
  await ACTIONS['remove from a goal'].run(app);
  const undo = await screen.findByRole('button', { name: 'Undo' });
  await app.settle();
  app.refuse();
  await app.user.click(undo);
  await app.settle();
  expect([held('mv-out'), held('mv-in')]).toEqual([true, true]);
  await app.mend();
  expect([held('mv-out'), held('mv-in')]).toEqual([false, false]);
  expect(await app.query('SELECT goal_id FROM entries')).toEqual([
    { goal_id: 'g1' },
    { goal_id: 'g1' },
  ]);
});

it('a second bulk action on the same Entry writes nothing and keeps the selection', async () => {
  const app = await categoryUndoKept();
  const before = await stored(app);
  const tick = await screen.findByRole('checkbox', { name: 'Select Rent' });
  await app.user.click(tick);
  await app.user.click(await screen.findByRole('button', { name: 'Category' }));
  await app.settle();
  expect(screen.queryByRole('dialog')).toBeNull();
  expect(tick).toBeChecked();
  expect(app.unsaved()).toBe(1);
  expect(await stored(app)).toEqual(before);
});
