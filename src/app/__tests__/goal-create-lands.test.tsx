/** A new Goal whose first save was stored but whose answer was lost (#700). */
import type { SqlValue } from '@/db/client/db-client';
import { createGoalStatement } from '@/db/repositories/goal-writes-repository';
import { goalStatement, testGoal } from '@/db/testing/goal-fixture';
import type { GoalId, UtcMillis } from '@/domain';
import { screen, within } from '@testing-library/react';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';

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

interface Stored extends Record<string, SqlValue> {
  id: string;
  name: string;
  sort_order: number;
}

const stored = (app: App) =>
  app.query<Stored>("SELECT id, name, sort_order FROM goals WHERE id <> 'goal-1' ORDER BY id");

/** "Trip" added after "Holiday", stored but unanswered, then left and renamed to "Japan". */
const renamedAfterLostCreate = async () => {
  const app = await openKeptApp('/plan/goals', [goalStatement(testGoal())]);
  opened = app;
  await app.go('/plan/goals/new');
  const fresh = within(await screen.findByRole('dialog'));
  await app.user.type(await fresh.findByLabelText('Goal name'), 'Trip');
  await app.user.type(fresh.getByLabelText('Target amount'), '100');
  app.loseAnswer();
  await app.user.click(fresh.getByRole('button', { name: 'Save' }));
  await app.settle();
  const [created] = await stored(app);
  if (created === undefined) throw new Error('the create was not stored');
  await app.user.click(fresh.getByRole('button', { name: 'Cancel' }));
  await app.settle();

  await app.go(`/plan/goals/${created.id}/edit`);
  const edit = within(await screen.findByRole('dialog', { name: 'Edit goal' }));
  const name = await edit.findByLabelText('Goal name');
  await app.user.clear(name);
  await app.user.type(name, 'Japan');
  await app.user.click(edit.getByRole('button', { name: 'Save' }));
  await app.settle();
  await app.retry();
  return { app, created };
};

it('stores an edit made after a create whose answer was lost, with nothing left unsaved', async () => {
  const { app, created } = await renamedAfterLostCreate();

  expect(await stored(app)).toEqual([{ ...created, name: 'Japan' }]);
  expect(app.unsaved()).toBe(0);
});

it('keeps the edit and the place in the order when the create is sent once more', async () => {
  const { app, created } = await renamedAfterLostCreate();
  const again = testGoal({ id: created.id as GoalId, name: 'Trip' });

  await app.write('again', createGoalStatement(again, 2 as UtcMillis));

  expect(await stored(app)).toEqual([{ ...created, name: 'Japan' }]);
  expect(app.unsaved()).toBe(0);
});

it('still counts a create that is refused for another reason as unsaved', async () => {
  const app = await openKeptApp('/plan/goals', [goalStatement(testGoal())]);
  opened = app;
  await screen.findByRole('link', { name: 'Holiday' });
  const nameless = testGoal({ id: 'goal-2' as GoalId, name: null as unknown as string });

  await app.write('nameless', createGoalStatement(nameless, 2 as UtcMillis));

  expect(app.unsaved()).toBe(1);
  expect(await stored(app)).toEqual([]);
});
