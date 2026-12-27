/** A waiting Archive does not lock the form: an edit saved after it is stored as well (#700). */
import { screen, within } from '@testing-library/react';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';

import { openKeptApp } from './helpers/kept-app';
import { REOPENED } from './helpers/reopened-forms';
import { startClock } from './helpers/schedule-app';

let opened: Awaited<ReturnType<typeof openKeptApp>> | undefined;
beforeEach(startClock);
afterEach(() => {
  opened?.stop();
  opened = undefined;
  vi.useRealTimers();
});

it.each([
  { noun: 'Budget', table: 'budgets', at: REOPENED[1] },
  { noun: 'Goal', table: 'goals', at: REOPENED[2] },
])('stores both the Archive of a $noun and the new name saved after it', async ({ table, at }) => {
  const app = await openKeptApp('/accounts', at.seed);
  opened = app;
  await screen.findByRole('navigation', { name: 'Workspaces' });
  await app.go(at.path);
  const inside = within(await screen.findByRole('dialog', { name: at.form }));
  const name = await inside.findByLabelText(at.field);

  app.refuse();
  await app.user.click(inside.getByRole('button', { name: 'Archive' }));
  await app.settle();
  expect(app.unsaved()).toBe(1);
  expect(name).toBeEnabled();

  await app.user.clear(name);
  await app.user.type(name, 'Travel');
  await app.user.click(inside.getByRole('button', { name: 'Save' }));
  await app.settle();
  expect(app.unsaved()).toBe(2);

  await app.mend();
  expect(await app.query(`SELECT name, is_archived FROM ${table} WHERE id = 'trip'`)).toEqual([
    { name: 'Travel', is_archived: 1 },
  ]);
  expect(app.unsaved()).toBe(0);
});
