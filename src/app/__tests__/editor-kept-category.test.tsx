/** A new Category whose save had to wait: its form waits for it, and only a new one does (#738). */
import { categorySeed, testCategory } from '@/db/testing';
import type { CategoryId } from '@/domain';
import { SAVED_TEXT } from '@/shared/lib/common-texts';
import { screen, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { expectKept, KEPT_LINE, openKeptApp } from './helpers/kept-app';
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

const editor = () => screen.queryByRole('dialog');
const inside = () => within(screen.getByRole('dialog'));
const button = (name: string) => inside().getByRole('button', { name });
const nameField = () => inside().getByLabelText('Category name');
const question = () => screen.queryByRole('dialog', { name: 'Discard changes?' });

const openForm = async (path: string) => {
  const app = await openKeptApp('/settings/categories', SEED);
  opened = app;
  await app.go(path);
  await within(await screen.findByRole('dialog')).findByLabelText('Category name');
  return app;
};

describe.each([
  ['New category', '/settings/categories/new', SAVED_TEXT],
  [
    'New subcategory',
    '/settings/categories/new?parent=x-food',
    'Subcategory Created: Pets → Zed Food',
  ],
])('%s, saved while storage refuses', (form, path, told) => {
  const rows = (app: App) => app.query("SELECT name FROM categories WHERE name LIKE 'Pets%'");

  const saveRefused = async () => {
    const app = await openForm(path);
    await app.user.type(nameField(), 'Pets');
    app.refuse();
    await app.user.click(button('Save'));
    await app.settle();
    return app;
  };

  it('only Cancel is on while it waits; then it closes and says it once', async () => {
    const app = await saveRefused();
    await expectKept(form, 'Save');
    expect(nameField()).toBeDisabled();
    for (const radio of inside().getAllByRole('radio')) expect(radio).toBeDisabled();
    // Every button but Cancel and the corner close: icons, colours, the parent and Save.
    const on = inside()
      .getAllByRole('button')
      .filter((one) => !one.matches(':disabled'));
    expect(on).toEqual([button('Cancel'), button('Close')]);
    expect(screen.queryByText(told)).toBeNull();

    await app.mend();
    await app.retry();
    expect(await rows(app)).toEqual([{ name: 'Pets' }]);
    expect(app.unsaved()).toBe(0);
    expect(editor()).toBeNull();
    expect(screen.getAllByText(told)).toHaveLength(1);
  });

  it('refused for good: told, all is on again, and a second Save lands', async () => {
    const app = await saveRefused();
    app.refuseForGood();
    await app.retry();
    expect(await screen.findAllByText(/Zed Car/)).toHaveLength(1);
    expect(screen.queryByText(told)).toBeNull();
    expect(inside().queryByText(KEPT_LINE)).toBeNull();
    expect(nameField()).toBeEnabled();
    expect(nameField()).toHaveValue('Pets');

    app.work();
    await app.user.type(nameField(), '!');
    await app.user.click(button('Save'));
    await app.settle();
    expect(await rows(app)).toEqual([{ name: 'Pets!' }]);
    expect(editor()).toBeNull();
  });

  it.each([
    ['Cancel', (app: App) => app.user.click(button('Cancel'))],
    ['Back', (app: App) => app.go(-1)],
  ])('%s while it waits asks nothing, and the save goes on', async (_way, leave) => {
    const app = await saveRefused();
    await leave(app);
    await app.settle();
    expect(question()).toBeNull();
    expect(editor()).toBeNull();
    await app.mend();
    expect(await rows(app)).toEqual([{ name: 'Pets' }]);
    expect(screen.getAllByText(told)).toHaveLength(1);
  });

  it('a double press of Save, then Enter while it waits, makes one Category', async () => {
    const app = await openForm(path);
    await app.user.type(nameField(), 'Pets');
    app.refuse();
    await app.user.dblClick(button('Save'));
    await app.user.keyboard('{Enter}');
    await app.settle();
    expect(app.unsaved()).toBe(1);
    await app.mend();
    expect(await rows(app)).toEqual([{ name: 'Pets' }]);
    expect(screen.getAllByText(told)).toHaveLength(1);
  });
});

it('an edit does not wait: its fields and Save stay on, and the last name is stored', async () => {
  const app = await openForm('/settings/categories/x-food');
  await app.user.type(nameField(), '1');
  app.refuse();
  await app.user.click(button('Save'));
  await app.settle();
  expect(app.unsaved()).toBe(1);
  expect(inside().queryByText(KEPT_LINE)).toBeNull();
  await app.user.type(nameField(), '2');
  app.work();
  await app.user.click(button('Save'));
  await app.settle();
  expect(editor()).toBeNull();
  expect(await app.query("SELECT name FROM categories WHERE id = 'x-food'")).toEqual([
    { name: 'Zed Food12' },
  ]);
  expect(screen.getAllByText(SAVED_TEXT)).toHaveLength(1);
});
