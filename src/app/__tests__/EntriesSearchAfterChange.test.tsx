// @vitest-environment jsdom
/** A searched Entries list after a change of the data: the words stay, the list shows the new state. */
import { screen, waitFor, within } from '@testing-library/react';
import { describe, expect, it } from 'vitest';

import {
  ALL,
  field,
  LUNCHES,
  openList,
  pause,
  rows,
  setUpSearchClock,
} from './helpers/entries-search';

setUpSearchClock();

type App = Awaited<ReturnType<typeof openList>>;

const closed = () =>
  waitFor(() => {
    expect(screen.queryByRole('dialog')).toBeNull();
  });
const newLink = () => screen.getByRole('link', { name: 'New Entry' });

async function addEntry({ user }: App, title: string) {
  await user.click(newLink());
  const dialog = await screen.findByRole('dialog', { name: 'New entry' });
  await user.type(await within(dialog).findByLabelText('Amount'), '10');
  await user.type(within(dialog).getByLabelText('Title (optional)'), title);
  await user.click(within(dialog).getByRole('button', { name: 'Groceries' }));
  await user.click(within(dialog).getByRole('button', { name: 'Save' }));
  await closed();
}

async function openRow({ press }: App, title: string) {
  await press(new RegExp(`^${title}`));
  const dialog = await screen.findByRole('dialog', { name: 'Edit entry' });
  await within(dialog).findByLabelText('Amount');
  return dialog;
}

describe('A searched list after a change', () => {
  it('takes a new Entry only when it matches', async () => {
    const app = await openList();
    await app.search('lunch');
    await rows(LUNCHES);
    const known = [...ALL, 'Lunch snack', 'Taxi'];
    await addEntry(app, 'Lunch snack');
    await rows([...LUNCHES, 'Lunch snack'], known);
    await addEntry(app, 'Taxi');
    await pause();
    await rows([...LUNCHES, 'Lunch snack'], known);
    expect(field()).toHaveValue('lunch');
    await app.search('taxi');
    await rows(['Taxi'], known);
  });

  it('drops an edited Entry that no longer matches, and finds it by its new title', async () => {
    const app = await openList();
    await app.search('lunch');
    await rows(LUNCHES);
    const dialog = await openRow(app, 'Lunch box');
    const title = await within(dialog).findByLabelText('Title (optional)');
    await app.user.clear(title);
    await app.user.type(title, 'Dinner box');
    await app.user.click(within(dialog).getByRole('button', { name: 'Save' }));
    await closed();
    const known = [...ALL, 'Dinner box'];
    await rows(['Lunch meeting'], known);
    expect(field()).toHaveValue('lunch');
    await app.search('dinner');
    await rows(['Dinner box'], known);
  });

  it('drops a deleted Entry and takes it back on Undo', async () => {
    const app = await openList();
    await app.search('lunch');
    await rows(LUNCHES);
    const dialog = await openRow(app, 'Lunch box');
    await app.user.click(within(dialog).getByRole('button', { name: 'Delete' }));
    await closed();
    await rows(['Lunch meeting']);
    expect(field()).toHaveValue('lunch');
    await app.press('Undo');
    await rows(LUNCHES);
    expect(field()).toHaveValue('lunch');
  });

  it('follows a bulk Category change, a bulk delete, and their Undo', async () => {
    const app = await openList();
    await app.search('snacks');
    await rows(LUNCHES);
    const selectBoth = async () => {
      await app.user.click(await screen.findByRole('checkbox', { name: 'Select Lunch box' }));
      await app.press('Select all');
      await screen.findByText(/^2 selected/);
    };
    await selectBoth();
    await app.press('Category');
    const dialog = await screen.findByRole('dialog');
    await app.user.click(within(dialog).getByRole('button', { name: 'Transport' }));
    await app.user.click(within(dialog).getByRole('button', { name: 'Change' }));
    await screen.findByText('2 changed to Transport.');
    await rows([]);
    expect(field()).toHaveValue('snacks');
    await app.press('Undo');
    await rows(LUNCHES);
    await selectBoth();
    await app.press('Delete');
    await screen.findByText('Deleted 2 entries.');
    await rows([]);
    expect(field()).toHaveValue('snacks');
    await app.press('Undo');
    await rows(LUNCHES);
    expect(field()).toHaveValue('snacks');
  });
});

describe('A searched list behind a closed box', () => {
  it('stays searched after Cancel and Escape, and takes new words at once', async () => {
    const app = await openList();
    await app.search('lunch');
    await rows(LUNCHES);
    const dialog = await openRow(app, 'Lunch box');
    await app.user.click(within(dialog).getByRole('button', { name: 'Cancel' }));
    await closed();
    await pause();
    await rows(LUNCHES);
    expect(field()).toHaveValue('lunch');
    await openRow(app, 'Lunch box');
    await app.user.keyboard('{Escape}');
    await closed();
    await pause();
    await rows(LUNCHES);
    expect(field()).toHaveValue('lunch');
    await app.search('salary');
    await rows(['Salary pay']);
  });

  it.each([
    ['an Account', '/accounts/chq/edit', 'Name', 'chequing', 'everyday', ['Lunch box']],
    ['a Category', '/settings/categories/cat-snacks', 'Category name', 'snacks', 'treats', LUNCHES],
  ])(
    'finds by the new name after %s is renamed on its page',
    async (_what, path, label, before, after, found) => {
      const app = await openList();
      await app.search(before);
      await rows(found);
      await app.go(path);
      const dialog = await screen.findByRole('dialog', { name: /^Edit/ });
      const name = await within(dialog).findByLabelText(label);
      await app.user.clear(name);
      await app.user.type(name, after);
      await app.user.click(within(dialog).getByRole('button', { name: 'Save' }));
      await closed();
      while (app.router.state.location.pathname !== '/entries') await app.go(-1);
      await rows([]);
      expect(field()).toHaveValue(before);
      await app.search(after);
      await rows(found);
    },
  );
});
