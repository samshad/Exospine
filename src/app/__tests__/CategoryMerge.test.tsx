import {
  categorySeed,
  entrySeed,
  savedTitleSeed,
  testCategory,
  testEntry,
  testSavedTitle,
} from '@/db/testing';
import type { CategoryId, EntryId, SavedTitleId } from '@/domain';
import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it } from 'vitest';

import { ONBOARDED, renderApp } from './helpers/render-app';

const cat = (text: string) => text as CategoryId;
const entry = (id: string, over: Parameters<typeof testEntry>[0]) =>
  testEntry({ id: id as EntryId, ...over });

const CLEAR_STARTERS = { sql: 'DELETE FROM categories', params: [] };

const SEED = [
  ...ONBOARDED,
  CLEAR_STARTERS,
  ...categorySeed([
    testCategory({ id: cat('x-food'), name: 'Zed Food', sortOrder: 0 }),
    testCategory({ id: cat('x-coffee'), name: 'Zed Coffee', parentId: cat('x-food') }),
    testCategory({ id: cat('x-tea'), name: 'Zed Tea', parentId: cat('x-food'), sortOrder: 1 }),
    testCategory({ id: cat('x-shop'), name: 'Zed Shopping', sortOrder: 1 }),
    testCategory({ id: cat('x-costco'), name: 'Zed Costco', parentId: cat('x-shop') }),
    testCategory({ id: cat('x-pets'), name: 'Zed Pets', sortOrder: 2 }),
    testCategory({ id: cat('x-old'), name: 'Zed Old', sortOrder: 3, isArchived: true }),
    testCategory({ id: cat('x-pay'), name: 'Zed Pay', kind: 'income', sortOrder: 4 }),
  ]),
  ...entrySeed([
    entry('e1', { categoryId: cat('x-shop') }),
    entry('e2', { categoryId: cat('x-shop') }),
    entry('e3', { categoryId: cat('x-shop'), subcategoryId: cat('x-costco') }),
    entry('e4', { categoryId: cat('x-pets') }),
  ]),
  ...savedTitleSeed([
    testSavedTitle({ id: 't1' as SavedTitleId, pattern: 'Pet shop', categoryId: cat('x-pets') }),
    testSavedTitle({ id: 't2' as SavedTitleId, pattern: 'Vet', categoryId: cat('x-pets') }),
  ]),
];

const ONLY_ONE = [
  ...ONBOARDED,
  CLEAR_STARTERS,
  ...categorySeed([
    testCategory({ id: cat('x-food'), name: 'Zed Food' }),
    testCategory({ id: cat('x-sub'), name: 'Zed Sub', parentId: cat('x-food') }),
    testCategory({ id: cat('x-pay'), name: 'Zed Pay', kind: 'income' }),
    testCategory({
      id: cat('x-paysub'),
      name: 'Zed Bonus',
      kind: 'income',
      parentId: cat('x-pay'),
    }),
  ]),
];

async function open(categoryId: string, seed = SEED) {
  renderApp({ path: `/settings/categories/${categoryId}`, seed });
  const user = userEvent.setup();
  await screen.findByRole('dialog', { name: /^Edit (sub)?category$/ });
  await screen.findByLabelText('Category name');
  return user;
}

async function startMerge(user: ReturnType<typeof userEvent.setup>, name: string) {
  await user.click(screen.getByRole('button', { name: 'Actions' }));
  await user.click(await screen.findByRole('menuitem', { name }));
}

describe('Category Merge from the Actions menu', () => {
  it('puts the merge item before Archive, named by level', async () => {
    const user = await open('x-pets');
    await user.click(screen.getByRole('button', { name: 'Actions' }));
    const names = (await screen.findAllByRole('menuitem')).map((item) => item.textContent);
    expect(names.indexOf('Merge Category…')).toBeGreaterThanOrEqual(0);
    expect(names.indexOf('Merge Category…')).toBeLessThan(names.indexOf('Archive'));
  });

  it('reads Merge Subcategory… for a Subcategory', async () => {
    const user = await open('x-coffee');
    await user.click(screen.getByRole('button', { name: 'Actions' }));
    expect(await screen.findByRole('menuitem', { name: 'Merge Subcategory…' })).toBeVisible();
  });

  it('lists only same-Kind, live, other main Categories', async () => {
    const user = await open('x-pets');
    await startMerge(user, 'Merge Category…');
    const picker = await screen.findByRole('dialog', { name: 'Merge "Zed Pets" into' });
    const rows = within(picker)
      .getAllByRole('button')
      .map((b) => b.textContent);
    expect(rows).toEqual(['Zed Food', 'Zed Shopping', 'Cancel']);
  });

  it('lists Subcategories as Parent → Sub across parents', async () => {
    const user = await open('x-coffee');
    await startMerge(user, 'Merge Subcategory…');
    const picker = await screen.findByRole('dialog', {
      name: 'Merge "Zed Food → Zed Coffee" into',
    });
    const rows = within(picker)
      .getAllByRole('button')
      .map((b) => b.textContent);
    expect(rows).toEqual(['Zed Food → Zed Tea', 'Zed Shopping → Zed Costco', 'Cancel']);
  });

  it('says so when no other category or subcategory fits (expense and income)', async () => {
    const user = await open('x-pay', ONLY_ONE);
    await startMerge(user, 'Merge Category…');
    expect(await screen.findByText('No other income categories to merge into.')).toBeVisible();
  });

  it('says so for an only Subcategory', async () => {
    const user = await open('x-sub', ONLY_ONE);
    await startMerge(user, 'Merge Subcategory…');
    expect(await screen.findByText('No other expense subcategories to merge into.')).toBeVisible();
  });

  it('says so for an only income Subcategory', async () => {
    const user = await open('x-paysub', ONLY_ONE);
    await startMerge(user, 'Merge Subcategory…');
    expect(await screen.findByText('No other income subcategories to merge into.')).toBeVisible();
  });

  it('says so for an only expense main', async () => {
    const user = await open('x-food', ONLY_ONE);
    await startMerge(user, 'Merge Category…');
    expect(await screen.findByText('No other expense categories to merge into.')).toBeVisible();
  });

  it('confirms with the body, the Subcategories line and the count line (plural)', async () => {
    const user = await open('x-shop');
    await startMerge(user, 'Merge Category…');
    await user.click(await screen.findByRole('button', { name: 'Zed Food' }));
    const confirm = await screen.findByRole('dialog', { name: 'Merge into "Zed Food"?' });
    expect(
      within(confirm).getByText(
        'Every entry in Zed Shopping moves to Zed Food, and Zed Shopping is removed.',
      ),
    ).toBeVisible();
    expect(
      await within(confirm).findByText(
        'Subcategories with the same name join; the others move under Zed Food.',
      ),
    ).toBeVisible();
    expect(within(confirm).getByText('3 entries move.')).toBeVisible();
    expect(within(confirm).getByText("This can't be undone.")).toBeVisible();
  });

  it('counts entries and Saved Titles together, and leaves out the Subcategories line', async () => {
    const user = await open('x-pets');
    await startMerge(user, 'Merge Category…');
    await user.click(await screen.findByRole('button', { name: 'Zed Food' }));
    const confirm = await screen.findByRole('dialog', { name: 'Merge into "Zed Food"?' });
    expect(await within(confirm).findByText('1 entry and 2 Saved Titles move.')).toBeVisible();
    expect(within(confirm).queryByText(/Subcategories with the same name/)).toBeNull();
  });

  it('leaves the count line out at zero', async () => {
    const user = await open('x-old');
    await startMerge(user, 'Merge Category…');
    await user.click(await screen.findByRole('button', { name: 'Zed Food' }));
    const confirm = await screen.findByRole('dialog', { name: 'Merge into "Zed Food"?' });
    await waitFor(() => {
      expect(within(confirm).getByRole('button', { name: 'Merge' })).toBeEnabled();
    });
    expect(within(confirm).queryByText(/move\./)).toBeNull();
  });

  it('reads Parent → Sub in the title, body and toast for a Subcategory merge', async () => {
    const user = await open('x-costco');
    await startMerge(user, 'Merge Subcategory…');
    await user.click(await screen.findByRole('button', { name: 'Zed Food → Zed Coffee' }));
    const confirm = await screen.findByRole('dialog', {
      name: 'Merge into "Zed Food → Zed Coffee"?',
    });
    expect(
      within(confirm).getByText(
        'Every entry in Zed Shopping → Zed Costco moves to Zed Food → Zed Coffee, and Zed Shopping → Zed Costco is removed.',
      ),
    ).toBeVisible();
    expect(await within(confirm).findByText('1 entry moves.')).toBeVisible();
    await user.click(within(confirm).getByRole('button', { name: 'Merge' }));
    expect(await screen.findByText('Merged into Zed Food → Zed Coffee')).toBeVisible();
  });

  it('merges, closes the editor with no discard prompt and drops unsaved edits', async () => {
    const user = await open('x-pets');
    await user.type(screen.getByLabelText('Category name'), ' extra');
    await startMerge(user, 'Merge Category…');
    await user.click(await screen.findByRole('button', { name: 'Zed Food' }));
    const confirm = await screen.findByRole('dialog', { name: 'Merge into "Zed Food"?' });
    await waitFor(() => {
      expect(within(confirm).getByRole('button', { name: 'Merge' })).toBeEnabled();
    });
    await user.click(within(confirm).getByRole('button', { name: 'Merge' }));
    expect(await screen.findByText('Merged into Zed Food')).toBeVisible();
    expect(screen.queryByText(/Discard changes/)).not.toBeInTheDocument();
    await waitFor(() => {
      expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    });
    expect(within(await screen.findByRole('main')).queryByText('Zed Pets extra')).toBeNull();
  });

  it('Cancel in the picker and in the confirm keeps the editor and its edits', async () => {
    const user = await open('x-pets');
    await user.type(screen.getByLabelText('Category name'), ' extra');
    await startMerge(user, 'Merge Category…');
    const picker = await screen.findByRole('dialog', { name: 'Merge "Zed Pets" into' });
    await user.click(within(picker).getByRole('button', { name: 'Cancel' }));
    expect(screen.getByLabelText('Category name')).toHaveValue('Zed Pets extra');
    await startMerge(user, 'Merge Category…');
    await user.click(await screen.findByRole('button', { name: 'Zed Food' }));
    const confirm = await screen.findByRole('dialog', { name: 'Merge into "Zed Food"?' });
    await user.click(within(confirm).getByRole('button', { name: 'Cancel' }));
    expect(screen.getByLabelText('Category name')).toHaveValue('Zed Pets extra');
  });
});
