import { categorySeed, entrySeed, testCategory, testEntry } from '@/db/testing';
import type { CategoryId, EntryId } from '@/domain';
import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it } from 'vitest';

import { controlledStart } from './helpers/controlled-start';
import { ONBOARDED, renderApp } from './helpers/render-app';

const cat = (text: string) => text as CategoryId;

const SEED = [
  ...ONBOARDED,
  ...categorySeed([
    testCategory({ id: cat('x-pets'), name: 'Zed Pets', sortOrder: 20 }),
    testCategory({ id: cat('x-food'), name: 'Zed Food', sortOrder: 21 }),
    testCategory({ id: cat('x-coffee'), name: 'Zed Coffee', parentId: cat('x-food') }),
    testCategory({ id: cat('x-rent'), name: 'Zed Rent', sortOrder: 22 }),
    testCategory({ id: cat('x-fun'), name: 'Zed Fun', sortOrder: 23 }),
    testCategory({ id: cat('x-games'), name: 'Zed Games', parentId: cat('x-fun') }),
    testCategory({ id: cat('x-old'), name: 'Zed Old', isArchived: true }),
  ]),
  ...entrySeed([
    testEntry({ id: 'e-rent' as EntryId, categoryId: cat('x-rent') }),
    testEntry({ id: 'e-old' as EntryId, categoryId: cat('x-old') }),
    testEntry({
      id: 'e-games' as EntryId,
      categoryId: cat('x-fun'),
      subcategoryId: cat('x-games'),
    }),
  ]),
];

const FAIL_DELETES = {
  sql: "CREATE TRIGGER t BEFORE DELETE ON categories BEGIN SELECT RAISE(ABORT, 'disk full'); END",
  params: [],
};

async function open(
  categoryId: string,
  start?: () => ReturnType<ReturnType<typeof controlledStart>['start']>,
) {
  if (start === undefined) renderApp({ path: `/settings/categories/${categoryId}`, seed: SEED });
  else renderApp({ path: `/settings/categories/${categoryId}`, start });
  const user = userEvent.setup();
  await screen.findByRole('dialog', { name: /^Edit (sub)?category$/ });
  await screen.findByLabelText('Category name');
  return user;
}

const deleteButton = () => screen.getByRole('button', { name: 'Delete' });

describe('Category delete', () => {
  it('deletes an unused Category at once with an Undo that brings it back', async () => {
    const user = await open('x-pets');
    await user.click(deleteButton());
    expect(await screen.findByText('Category deleted')).toBeVisible();
    await waitFor(() => {
      expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    });
    const main = within(await screen.findByRole('main'));
    expect(main.queryByText('Zed Pets')).not.toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Undo' }));
    expect(await main.findByText('Zed Pets')).toBeVisible();
  });

  it('keeps Delete out of the Actions menu and off a new Category', async () => {
    const user = await open('x-pets');
    await user.click(screen.getByRole('button', { name: 'Actions' }));
    expect(screen.queryByRole('menuitem', { name: 'Delete' })).not.toBeInTheDocument();
  });

  it('offers no Delete on a new Category', async () => {
    renderApp({ path: '/settings/categories/new', seed: SEED });
    await screen.findByLabelText('Category name');
    expect(screen.queryByRole('button', { name: 'Delete' })).toBeNull();
  });

  it('drops unsaved edits without the discard prompt', async () => {
    const user = await open('x-pets');
    await user.type(screen.getByLabelText('Category name'), ' extra');
    await user.click(deleteButton());
    expect(await screen.findByText('Category deleted')).toBeVisible();
    expect(screen.queryByText(/Discard changes/)).not.toBeInTheDocument();
    await waitFor(() => {
      expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    });
  });

  it('refuses a Category with entries and archives it instead', async () => {
    const user = await open('x-rent');
    await user.click(deleteButton());
    const dialog = await screen.findByRole('dialog', { name: 'Can\'t delete "Zed Rent"' });
    expect(within(dialog).getByText('1 entry uses it.')).toBeVisible();
    expect(screen.getByLabelText('Category name', { selector: 'input' })).toBeInTheDocument();
    await user.click(within(dialog).getByRole('button', { name: 'Archive instead' }));
    expect(await screen.findByText('Zed Rent archived')).toBeVisible();
    await waitFor(() => {
      expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    });
  });

  it('lists Subcategories first when a main Category still has them', async () => {
    const user = await open('x-food');
    await user.click(deleteButton());
    const dialog = await screen.findByRole('dialog', { name: 'Can\'t delete "Zed Food"' });
    expect(within(dialog).getByText('1 subcategory uses it.')).toBeVisible();
  });

  it('offers no Archive instead for an archived Category', async () => {
    const user = await open('x-old');
    await user.click(deleteButton());
    const dialog = await screen.findByRole('dialog', { name: 'Can\'t delete "Zed Old"' });
    expect(within(dialog).getByRole('button', { name: 'Cancel' })).toBeVisible();
    expect(within(dialog).queryByRole('button', { name: 'Archive instead' })).toBeNull();
  });

  it('shows Could not delete category when the delete was not kept', async () => {
    const c = controlledStart(SEED);
    const user = await open('x-pets', c.start);
    c.stop();
    await user.click(deleteButton());
    expect(await screen.findByText('Could not delete category')).toBeVisible();
    expect(screen.queryByText('Category deleted')).toBeNull();
  });

  it('closes quietly, with no toast, when another tab already deleted the Category', async () => {
    const c = controlledStart(SEED);
    const user = await open('x-pets', c.start);
    await c.write([{ sql: "DELETE FROM categories WHERE id = 'x-pets'", params: [] }]);
    await user.click(deleteButton());
    await waitFor(() => {
      expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    });
    expect(screen.queryByText('Category deleted')).toBeNull();
    expect(screen.queryByText('Could not delete category')).toBeNull();
  });

  it('shows no failure text while the delete is retrying', async () => {
    const user = await open('x-pets', controlledStart([...SEED, FAIL_DELETES]).start);
    await user.click(deleteButton());
    expect(await screen.findByText('1 change not saved. Retrying…')).toBeVisible();
    expect(screen.queryByText('Could not delete category')).toBeNull();
  });
});

describe('Subcategory row delete', () => {
  it('shows Could not delete subcategory when the delete was not kept', async () => {
    const c = controlledStart(SEED);
    const user = await open('x-food', c.start);
    c.stop();
    await user.click(screen.getByRole('button', { name: 'Delete subcategory Zed Coffee' }));
    expect(await screen.findByText('Could not delete subcategory')).toBeVisible();
    expect(screen.queryByText('Subcategory deleted')).toBeNull();
  });

  it('deletes a Subcategory, keeps the parent editor open and Undo brings it back', async () => {
    const user = await open('x-food');
    await user.click(screen.getByRole('button', { name: 'Delete subcategory Zed Coffee' }));
    expect(await screen.findByText('Subcategory deleted')).toBeVisible();
    const editor = screen.getByRole('dialog', { name: 'Edit category' });
    await waitFor(() => {
      expect(within(editor).queryByText('Zed Coffee')).not.toBeInTheDocument();
    });
    await user.click(screen.getByRole('button', { name: 'Undo' }));
    await waitFor(() => {
      expect(within(editor).getByText('Zed Coffee')).toBeVisible();
    });
    expect(editor).toBeInTheDocument();
  });

  it('refuses a used Subcategory and archives it instead, parent stays open', async () => {
    const user = await open('x-fun');
    await user.click(screen.getByRole('button', { name: 'Delete subcategory Zed Games' }));
    const dialog = await screen.findByRole('dialog', { name: 'Can\'t delete "Zed Games"' });
    expect(within(dialog).getByText('1 entry uses it.')).toBeVisible();
    await user.click(within(dialog).getByRole('button', { name: 'Archive instead' }));
    expect(await screen.findByText('Zed Games archived')).toBeVisible();
    expect(screen.getByLabelText('Category name', { selector: 'input' })).toBeInTheDocument();
  });

  it('keeps unsaved edits in the parent editor when a row is deleted', async () => {
    const user = await open('x-food');
    await user.type(screen.getByLabelText('Category name'), ' extra');
    await user.click(screen.getByRole('button', { name: 'Delete subcategory Zed Coffee' }));
    expect(await screen.findByText('Subcategory deleted')).toBeVisible();
    expect(screen.getByLabelText('Category name')).toHaveValue('Zed Food extra');
  });
});
