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
  { sql: 'DELETE FROM categories', params: [] },
  ...categorySeed([
    testCategory({ id: cat('x-food'), name: 'Zed Food', sortOrder: 0 }),
    testCategory({ id: cat('x-coffee'), name: 'Zed Coffee', parentId: cat('x-food') }),
    testCategory({ id: cat('x-tea'), name: 'Zed Tea', parentId: cat('x-food'), sortOrder: 1 }),
    testCategory({ id: cat('x-shop'), name: 'Zed Shopping', sortOrder: 1 }),
    testCategory({ id: cat('x-pets'), name: 'Zed Pets', sortOrder: 2 }),
  ]),
  ...entrySeed([
    testEntry({ id: 'e1' as EntryId, categoryId: cat('x-pets') }),
    testEntry({ id: 'e2' as EntryId, categoryId: cat('x-food'), subcategoryId: cat('x-coffee') }),
  ]),
];

const FAIL_DELETES = {
  sql: "CREATE TRIGGER t BEFORE DELETE ON categories BEGIN SELECT RAISE(ABORT, 'disk full'); END",
  params: [],
};

async function open(categoryId: string, seed = SEED) {
  const c = controlledStart(seed);
  renderApp({ path: `/settings/categories/${categoryId}`, start: c.start });
  const user = userEvent.setup();
  await screen.findByRole('dialog', { name: /^Edit (sub)?category$/ });
  await screen.findByLabelText('Category name');
  return { user, c };
}

type User = ReturnType<typeof userEvent.setup>;

/** Delete on a used Category, then "Merge into…" in the "Can't delete" dialog. */
async function mergeFromCantDelete(user: User, name: string, via: 'editor' | 'row') {
  const button =
    via === 'editor'
      ? screen.getByRole('button', { name: 'Delete' })
      : screen.getByRole('button', { name: `Delete subcategory ${name}` });
  await user.click(button);
  const dialog = await screen.findByRole('dialog', { name: /^Can't delete / });
  await user.click(within(dialog).getByRole('button', { name: 'Merge into…' }));
}

describe('Category Merge from "Can\'t delete"', () => {
  it('opens the picker for the refused Category from the editor', async () => {
    const { user } = await open('x-pets');
    await mergeFromCantDelete(user, 'Zed Pets', 'editor');
    const picker = await screen.findByRole('dialog', { name: 'Merge "Zed Pets" into' });
    expect(within(picker).getByRole('button', { name: 'Zed Food' })).toBeVisible();
    expect(screen.queryByRole('dialog', { name: /^Can't delete / })).toBeNull();
  });

  it('merges from a Subcategory row and keeps the parent editor open with its edits', async () => {
    const { user } = await open('x-food');
    await user.type(screen.getByLabelText('Category name'), ' edited');
    await mergeFromCantDelete(user, 'Zed Coffee', 'row');
    const picker = await screen.findByRole('dialog', {
      name: 'Merge "Zed Food → Zed Coffee" into',
    });
    await user.click(within(picker).getByRole('button', { name: 'Zed Food → Zed Tea' }));
    const confirm = await screen.findByRole('dialog', {
      name: 'Merge into "Zed Food → Zed Tea"?',
    });
    await waitFor(() => {
      expect(within(confirm).getByRole('button', { name: 'Merge' })).toBeEnabled();
    });
    await user.click(within(confirm).getByRole('button', { name: 'Merge' }));
    expect(await screen.findByText('Merged into Zed Food → Zed Tea')).toBeVisible();
    expect(screen.getByRole('dialog', { name: 'Edit category' })).toBeVisible();
    expect(screen.getByLabelText('Category name')).toHaveValue('Zed Food edited');
    await waitFor(() => {
      expect(
        screen.queryByRole('button', { name: 'Delete subcategory Zed Coffee' }),
      ).not.toBeInTheDocument();
    });
  });

  it('keeps unsaved edits when the picker or the confirm is cancelled', async () => {
    const { user } = await open('x-pets');
    await user.type(screen.getByLabelText('Category name'), ' edited');
    await mergeFromCantDelete(user, 'Zed Pets', 'editor');
    const picker = await screen.findByRole('dialog', { name: 'Merge "Zed Pets" into' });
    await user.click(within(picker).getByRole('button', { name: 'Cancel' }));
    expect(screen.getByLabelText('Category name')).toHaveValue('Zed Pets edited');
    await mergeFromCantDelete(user, 'Zed Pets', 'editor');
    await user.click(await screen.findByRole('button', { name: 'Zed Food' }));
    const confirm = await screen.findByRole('dialog', { name: 'Merge into "Zed Food"?' });
    await user.click(within(confirm).getByRole('button', { name: 'Cancel' }));
    expect(screen.getByRole('dialog', { name: 'Edit category' })).toBeVisible();
    expect(screen.getByLabelText('Category name')).toHaveValue('Zed Pets edited');
  });

  it('refuses a target archived after the picker opened, with its reason', async () => {
    const { user, c } = await open('x-pets');
    await mergeFromCantDelete(user, 'Zed Pets', 'editor');
    await user.click(await screen.findByRole('button', { name: 'Zed Food' }));
    const confirm = await screen.findByRole('dialog', { name: 'Merge into "Zed Food"?' });
    await c.write([
      { sql: "UPDATE categories SET is_archived = 1 WHERE id = 'x-food'", params: [] },
    ]);
    await waitFor(() => {
      expect(within(confirm).getByRole('button', { name: 'Merge' })).toBeEnabled();
    });
    await user.click(within(confirm).getByRole('button', { name: 'Merge' }));
    expect(await screen.findByText('Could not merge categories')).toBeVisible();
    expect(screen.getByText('Zed Food is archived.')).toBeVisible();
    expect(screen.queryByText(/^Merged into/)).toBeNull();
    expect(screen.getByRole('dialog', { name: 'Edit category' })).toBeVisible();
    expect(screen.getByLabelText('Category name')).toHaveValue('Zed Pets');
  });

  it('refuses a target deleted after the picker opened, with its reason', async () => {
    const { user, c } = await open('x-pets');
    await mergeFromCantDelete(user, 'Zed Pets', 'editor');
    await user.click(await screen.findByRole('button', { name: 'Zed Shopping' }));
    const confirm = await screen.findByRole('dialog', { name: 'Merge into "Zed Shopping"?' });
    await c.write([{ sql: "DELETE FROM categories WHERE id = 'x-shop'", params: [] }]);
    await waitFor(() => {
      expect(within(confirm).getByRole('button', { name: 'Merge' })).toBeEnabled();
    });
    await user.click(within(confirm).getByRole('button', { name: 'Merge' }));
    expect(await screen.findByText('Could not merge categories')).toBeVisible();
    expect(screen.getByText('The category no longer exists.')).toBeVisible();
    expect(screen.queryByText(/^Merged into/)).toBeNull();
    expect(screen.getByRole('dialog', { name: 'Edit category' })).toBeVisible();
    expect(screen.getByLabelText('Category name')).toHaveValue('Zed Pets');
  });

  it('shows a retrying merge only in the save banner, with no toast (story 32)', async () => {
    const { user } = await open('x-pets', [...SEED, FAIL_DELETES]);
    await mergeFromCantDelete(user, 'Zed Pets', 'editor');
    await user.click(await screen.findByRole('button', { name: 'Zed Food' }));
    const confirm = await screen.findByRole('dialog', { name: 'Merge into "Zed Food"?' });
    await waitFor(() => {
      expect(within(confirm).getByRole('button', { name: 'Merge' })).toBeEnabled();
    });
    await user.click(within(confirm).getByRole('button', { name: 'Merge' }));
    expect(await screen.findByText('1 change not saved. Retrying…')).toBeVisible();
    expect(screen.queryByText('Could not merge categories')).toBeNull();
    expect(screen.queryByText(/^Merged into/)).toBeNull();
  });
});
