/** The limit code is loaded only when a Category has limits; when it cannot be, nothing is restored (#700). */
import { screen } from '@testing-library/react';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';

import { deleteCategory, limitRow, openPlan, PETS, restore, stored } from './helpers/limit-restore';

vi.mock('@/db/repositories/category-limits-back', () => {
  throw new Error('Failed to fetch dynamically imported module');
});

beforeEach(() => {
  vi.useFakeTimers({ shouldAdvanceTime: true, toFake: ['Date'] });
});
afterEach(() => {
  vi.useRealTimers();
});

it('keeps the item in Recently Deleted and says the Restore failed', async () => {
  const app = await openPlan({}, [limitRow(PETS, 30000, null)]);
  await deleteCategory(app, PETS);
  await restore(app, 'Recently Deleted', 'Zed Pets');
  expect(await screen.findByText(/^Could not restore:/)).toBeInTheDocument();
  expect(screen.getByRole('listitem', { name: 'Zed Pets' })).toBeInTheDocument();
  expect(await app.query(`SELECT id FROM categories WHERE id = '${PETS}'`)).toEqual([]);
  expect(await stored(app)).toEqual([]);
  expect(app.unsaved()).toBe(0);
});

it('keeps the item in Recently Deleted and says the Undo failed', async () => {
  const app = await openPlan({}, [limitRow(PETS, 30000, null)]);
  await app.go(`/settings/categories/${PETS}`);
  await app.user.click(await screen.findByRole('button', { name: 'Delete' }));
  await screen.findByText(/category deleted/i);
  await restore(app, 'Undo', 'Zed Pets');
  expect(
    await screen.findByText("Couldn't undo. The category is in Recently Deleted."),
  ).toBeInTheDocument();
  expect(await app.query(`SELECT id FROM categories WHERE id = '${PETS}'`)).toEqual([]);
  expect(await app.query('SELECT id FROM recently_deleted')).toHaveLength(1);
  expect(await stored(app)).toEqual([]);
  expect(app.unsaved()).toBe(0);
});
