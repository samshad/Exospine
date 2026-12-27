/** A new Category that is stored, but whose answer is lost: a correction is never dropped (#738). */
import { categorySeed, testCategory } from '@/db/testing';
import type { CategoryId } from '@/domain';
import { SAVED_TEXT } from '@/shared/lib/common-texts';
import { screen, within } from '@testing-library/react';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';

import { openKeptApp } from './helpers/kept-app';
import { startClock } from './helpers/schedule-app';

let opened: Awaited<ReturnType<typeof openKeptApp>> | undefined;
beforeEach(startClock);
afterEach(() => {
  opened?.stop();
  opened = undefined;
  vi.useRealTimers();
});

const SEED = categorySeed([
  testCategory({ id: 'x-food' as CategoryId, name: 'Zed Food', sortOrder: 20 }),
]);

const CREATED = 'Subcategory Created: Pets → Zed Food';

it.each([
  ['name', 'New category', '/settings/categories/new', SAVED_TEXT],
  ['Kind', 'New category', '/settings/categories/new', SAVED_TEXT],
  ['name', 'New subcategory', '/settings/categories/new?parent=x-food', CREATED],
])(
  'a corrected %s of a %s is stored, or the form never took it',
  async (what, form, path, told) => {
    const app = await openKeptApp('/settings/categories', SEED);
    opened = app;
    await app.go(path);
    const inside = within(await screen.findByRole('dialog', { name: form }));
    const name = await inside.findByLabelText<HTMLInputElement>('Category name');
    const income = inside.getByRole('radio', { name: 'Income' });
    await app.user.type(name, 'Pets');
    app.loseAnswer();
    await app.user.click(inside.getByRole('button', { name: 'Save' }));
    await app.settle();
    expect(app.unsaved()).toBe(1);

    if (what === 'Kind') await app.user.click(income);
    else {
      const all = { initialSelectionStart: 0, initialSelectionEnd: 4 };
      await app.user.type(name, 'Cats', all);
    }
    // What the form shows now is what the person believes was saved.
    const shown = {
      name: name.value,
      kind: income.getAttribute('aria-checked') === 'true' ? 'income' : 'expense',
    };
    await app.user.click(inside.getByRole('button', { name: 'Save' }));
    await app.settle();
    await app.mend();

    const stored = await app.query(
      "SELECT name, kind FROM categories WHERE name IN ('Pets', 'Cats')",
    );
    expect(stored).toEqual([shown]);
    expect(screen.getAllByText(told)).toHaveLength(1);
    expect(screen.queryByRole('dialog')).toBeNull();
    expect(app.unsaved()).toBe(0);
  },
);

it('left, then the stored row is edited: "Saved." comes only once that edit is stored too', async () => {
  const app = await openKeptApp('/settings/categories', SEED);
  opened = app;
  const inside = () => within(screen.getByRole('dialog'));
  const press = (name: string) => app.user.click(inside().getByRole('button', { name }));
  await app.go('/settings/categories/new');
  await screen.findByRole('dialog', { name: 'New category' });
  await app.user.type(await inside().findByLabelText('Category name'), 'Pets');
  app.loseAnswer();
  await press('Save');
  await app.settle();
  await press('Cancel');
  await app.lookAgain();

  const names = () =>
    app.query<{ id: string; name: string }>(
      "SELECT id, name FROM categories WHERE name IN ('Pets', 'Cats')",
    );
  const [pets] = await names();
  await app.go(`/settings/categories/${pets?.id ?? 'none'}`);
  await screen.findByRole('dialog', { name: 'Edit category' });
  const name = await inside().findByLabelText('Category name');
  app.refuse();
  await app.user.clear(name);
  await app.user.type(name, 'Cats');
  await press('Save');
  await app.settle();
  expect(await names()).toEqual([pets]);
  expect(screen.queryByText(SAVED_TEXT)).toBeNull();

  await app.mend();
  expect(await names()).toEqual([{ id: pets?.id, name: 'Cats' }]);
  expect(app.unsaved()).toBe(0);
});
