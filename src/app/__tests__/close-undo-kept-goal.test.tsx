/** A deleted Goal with a planned Transfer on the closed Account, while the Undo of the close is kept (#700). */
import { screen, within } from '@testing-library/react';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';

import { toasts } from './helpers/close-kept';
import { goal, GOAL_BACK, keepUndoBesideGoal } from './helpers/close-kept-goal';
import { deleteAccountElsewhere } from './helpers/deleted-account';
import { startClock } from './helpers/schedule-app';

let opened: { readonly stop: () => void } | undefined;
beforeEach(startClock);
afterEach(() => {
  opened?.stop();
  opened = undefined;
  vi.useRealTimers();
});

it('a Goal restored while the Undo waits keeps its planned Transfer', async () => {
  const app = await keepUndoBesideGoal();
  opened = app;
  await app.restore();
  expect(toasts()).not.toContain('Goal restored');
  await app.mend();
  await app.restore();
  expect(await app.all()).toEqual(GOAL_BACK);
});

it('Delete forever of the Goal while the Undo waits deletes nothing', async () => {
  const app = await keepUndoBesideGoal();
  opened = app;
  await app.user.click(screen.getByRole('button', { name: 'Delete forever' }));
  const confirm = within(await screen.findByRole('dialog'));
  await app.user.click(confirm.getByRole('button', { name: 'Delete forever' }));
  await app.settle();
  expect(toasts().join()).not.toMatch(/deleted forever/i);
  await app.mend();
  await app.restore();
  expect(await app.all()).toEqual(GOAL_BACK);
});

it('an Undo that is refused lets go of the Goal, which comes back as the close left it', async () => {
  const app = await keepUndoBesideGoal();
  opened = app;
  await deleteAccountElsewhere(
    { write: async (sql) => (await app.meanwhile([{ sql }]), { saved: true }) },
    'chq',
  );
  await app.retry();
  expect(app.unsaved()).toBe(0);
  await app.restore();
  expect(toasts()).toContain('Goal restored');
  expect(await app.all()).toEqual({
    open: false,
    entries: ['rent default scheduled Rent'],
    bin: [],
    goals: [goal.name],
  });
});
