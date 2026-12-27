/** A new Category that waits is left, then the stored row gets another Kind or level (#738). */
import { categorySeed, testCategory } from '@/db/testing';
import type { CategoryId } from '@/domain';
import { SAVED_TEXT } from '@/shared/lib/common-texts';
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

const SEED = categorySeed([
  testCategory({ id: 'x-food' as CategoryId, name: 'Zed Food', sortOrder: 20 }),
]);

const inside = () => within(screen.getByRole('dialog'));
const press = (app: App, name: string) => app.user.click(inside().getByRole('button', { name }));
const rename = async (app: App, name: string) => {
  const field = await inside().findByLabelText('Category name');
  await app.user.clear(field);
  await app.user.type(field, name);
};
const pets = async (app: App) =>
  (
    await app.query<{ id: string; name: string; kind: string; parent_id: string | null }>(
      "SELECT id, name, kind, parent_id FROM categories WHERE name IN ('Pets', 'Cats')",
    )
  )[0];

/** "Pets" is stored, its insert still waits as its answer was lost, and the form is left. */
async function leaveWithLostAnswer() {
  const app = await openKeptApp('/settings/categories', SEED);
  opened = app;
  await app.go('/settings/categories/new');
  await screen.findByRole('dialog', { name: 'New category' });
  await rename(app, 'Pets');
  app.loseAnswer();
  await press(app, 'Save');
  await app.settle();
  await press(app, 'Cancel');
  await app.lookAgain();
  expect(app.unsaved()).toBe(1);
  const stored = await pets(app);
  if (stored === undefined) throw new Error('"Pets" is not stored');
  await app.go(`/settings/categories/${stored.id}`);
  await screen.findByRole('dialog', { name: 'Edit category' });
  await inside().findByLabelText('Category name');
  app.refuse();
  return { app, stored };
}

const toIncome = (app: App) => app.user.click(inside().getByRole('radio', { name: 'Income' }));
const underFood = async (app: App) => {
  await press(app, 'Actions');
  await app.user.click(await screen.findByRole('menuitem', { name: 'Make Subcategory' }));
  const picker = await screen.findByRole('dialog', { name: 'Select parent category' });
  await app.user.click(within(picker).getByRole('button', { name: 'Zed Food' }));
};
const nameThenIncome = async (app: App) => {
  await rename(app, 'Cats');
  await press(app, 'Save');
  await app.settle();
  await toIncome(app);
};

it.each([
  ['another Kind', toIncome, { kind: 'income' }, 2],
  ['another level', underFood, { parent_id: 'x-food' }, 2],
  ['a new name, then another Kind', nameThenIncome, { name: 'Cats', kind: 'income' }, 3],
])('%s: "Saved." comes only once it is stored too', async (_what, change, wanted, waiting) => {
  const { app, stored } = await leaveWithLostAnswer();
  await change(app);
  await press(app, 'Save');
  await app.settle();
  expect(app.unsaved()).toBe(waiting);
  expect(await pets(app)).toEqual(stored);
  expect(screen.queryByText(SAVED_TEXT)).toBeNull();

  await app.mend();
  await app.retry();
  expect(await pets(app)).toEqual({ ...stored, ...wanted });
  expect(app.unsaved()).toBe(0);
  expect(app.unsavedAtNextStart()).toBe('0');
  expect(screen.queryByText(/Nothing was changed/)).toBeNull();
  expect(screen.getAllByText(SAVED_TEXT)).toHaveLength(1);
});
