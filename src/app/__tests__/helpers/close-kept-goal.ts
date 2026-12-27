/** A deleted Goal with a planned Transfer on an Account that is closed (#700). */
import type { Statement } from '@/db';
import { planDeleteGoal } from '@/db/repositories/goal-delete-repository';
import { accountStatement, entrySeed, testAccount, testEntry, testTransfer } from '@/db/testing';
import { goalStatement, testGoal } from '@/db/testing/goal-fixture';
import { type AccountId, type CivilDate, type EntryId, utcMillis } from '@/domain';
import { screen, within } from '@testing-library/react';
import { expect } from 'vitest';

import { stored } from './close-kept';
import { openKeptApp } from './kept-app';

const [CHQ, SAV] = ['chq' as AccountId, 'sav' as AccountId];
export const goal = testGoal();
const WAITS = {
  status: 'scheduled',
  scheduleKind: 'upcoming',
  occurredOn: '2026-12-05' as CivilDate,
  dueOn: '2026-12-05' as CivilDate,
} as const;
const planned = testTransfer('trip', CHQ, SAV, { ...WAITS, goalId: goal.id, title: 'Trip' });
const rent = testEntry({ id: 'rent' as EntryId, title: 'Rent', accountId: CHQ, ...WAITS });

/** What is stored once the Undo has landed and the Goal was restored. */
export const GOAL_BACK = {
  open: true,
  entries: ['rent chq scheduled Rent', 'trip-in sav scheduled Trip', 'trip-out chq scheduled Trip'],
  bin: [],
  goals: [goal.name],
};

/** The Goal is deleted and Chequing closed (Rent goes to Cash), all saved; Undo is not pressed yet. */
export async function closeBesideGoal(extra: readonly Statement[] = []) {
  const app = await openKeptApp('/accounts/chq', [
    accountStatement(testAccount({ id: CHQ, name: 'Chequing' })),
    accountStatement(testAccount({ id: SAV, name: 'Savings' })),
    goalStatement(goal),
    ...entrySeed([...planned, rent]),
    ...extra,
  ]);
  const close = await screen.findByRole('button', { name: 'Close' });
  const gone = await planDeleteGoal(app, goal.id, utcMillis(Date.now()), 'goal-group');
  await app.write('delete-goal', ...(gone ?? []));
  await app.user.click(close);
  const dialog = within(await screen.findByRole('dialog', { name: 'Close "Chequing"?' }));
  await app.user.click(dialog.getByRole('button', { name: 'Close' }));
  const undo = await screen.findByRole('button', { name: 'Undo' });
  const toBin = async () => {
    await app.go('/settings/recently-deleted');
    await screen.findByRole('listitem', { name: goal.name });
  };
  const all = async () => {
    const goals = await app.query<{ name: string }>('SELECT name FROM goals');
    return { ...(await stored(app)), goals: goals.map(({ name }) => name) };
  };
  const restore = async (name: string = goal.name) => {
    const row = within(await screen.findByRole('listitem', { name }));
    await app.user.click(row.getByRole('button', { name: 'Restore' }));
    await app.settle();
  };
  return { ...app, undo, toBin, all, restore };
}

/** The same, then Undo is pressed while storage refuses; then Recently Deleted, and storage works. */
export async function keepUndoBesideGoal(extra?: readonly Statement[]) {
  const app = await closeBesideGoal(extra);
  app.refuse();
  await app.user.click(app.undo);
  await app.settle();
  expect(app.unsaved()).toBe(1);
  await app.toBin();
  app.work();
  return app;
}
