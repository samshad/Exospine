/** A deleted Goal comes back while the Undo of an Account close writes it too (#700 with #738). */
import { deleteBundleStatements } from '@/db/repositories/recently-deleted-repository';
import { testEntry } from '@/db/testing';
import { type AccountId, buildDeleteBundle, type EntryId, utcMillis } from '@/domain';
import { screen, within } from '@testing-library/react';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';

import { entryTarget } from './helpers/bin-app';
import { toasts } from './helpers/close-kept';
import { closeBesideGoal, goal, GOAL_BACK, keepUndoBesideGoal } from './helpers/close-kept-goal';
import { startClock } from './helpers/schedule-app';

let opened: { readonly stop: () => void } | undefined;
beforeEach(startClock);
afterEach(() => {
  opened?.stop();
  opened = undefined;
  vi.useRealTimers();
});

it('a Restore planned before the Undo landed is held back, then brings all of it', async () => {
  const app = await closeBesideGoal();
  opened = app;
  await app.toBin();
  // The Restore has read the Goal as the close left it when the Undo is written.
  app.slowReads('FROM saved_reports', 600, 1);
  await app.restore();
  await app.user.click(app.undo);
  await app.settle();
  expect(toasts()).not.toContain('Goal restored');
  expect((await app.all()).open).toBe(true);
  expect(await screen.findByText('Goal restored', {}, { timeout: 3000 })).toBeVisible();
  await app.settle();
  expect(await app.all()).toEqual(GOAL_BACK);
});

it('an Undo sent again after its answer was lost writes the Goal once', async () => {
  const app = await closeBesideGoal();
  opened = app;
  app.loseAnswer();
  await app.user.click(app.undo);
  await app.settle();
  await app.toBin();
  await app.restore();
  expect(toasts()).not.toContain('Goal restored');
  await app.mend();
  expect(app.unsaved()).toBe(0);
  await app.restore();
  expect(toasts()).toContain('Goal restored');
  expect(await app.all()).toEqual(GOAL_BACK);
});

it('"Restore both" of an Entry waits for its deleted Goal too', async () => {
  const gift = testEntry({
    id: 'saved' as EntryId,
    title: 'Saved up',
    accountId: 'sav' as AccountId,
    goalId: goal.id,
  });
  const app = await keepUndoBesideGoal(
    deleteBundleStatements(buildDeleteBundle([entryTarget(gift)], utcMillis(Date.now()), 'g')),
  );
  opened = app;
  await app.restore('Saved up');
  const both = async () => {
    const dialog = within(await screen.findByRole('dialog'));
    await app.user.click(dialog.getByRole('button', { name: 'Restore both' }));
    await app.settle();
  };
  await both();
  expect(toasts().join()).not.toMatch(/restored/i);
  await app.mend();
  await both();
  expect(await app.all()).toEqual({
    ...GOAL_BACK,
    entries: [GOAL_BACK.entries[0], 'saved sav posted Saved up', ...GOAL_BACK.entries.slice(1)],
  });
});
