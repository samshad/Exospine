import { categorySeed, testCategory } from '@/db/testing';
import type { StartupResult } from '@/db';
import type { CategoryId } from '@/domain';
import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it } from 'vitest';

import { controlledStart } from './helpers/controlled-start';
import { ONBOARDED, renderApp } from './helpers/render-app';

const id = (text: string) => text as CategoryId;

const SEED = [
  ...ONBOARDED,
  ...categorySeed([
    testCategory({ id: id('x-food'), name: 'Zed Food', sortOrder: 20 }),
    testCategory({ id: id('x-pay'), name: 'Zed Pay', kind: 'income', sortOrder: 20 }),
    testCategory({ id: id('x-coffee'), name: 'Zed Coffee', parentId: id('x-food') }),
  ]),
];

const FAIL_UPDATES = {
  sql: "CREATE TRIGGER t BEFORE UPDATE ON categories BEGIN SELECT RAISE(ABORT, 'disk full'); END",
  params: [],
};

async function openEdit(start: () => Promise<StartupResult>) {
  renderApp({ path: '/settings/categories/x-food', start });
  const user = userEvent.setup();
  const dialog = await screen.findByRole('dialog', { name: 'Edit category' });
  const name = await within(dialog).findByLabelText('Category name');
  await user.clear(name);
  await user.type(name, 'Zed Eats');
  return { user, dialog };
}

async function openNew(path = '/settings/categories') {
  const rendered = renderApp({ path, seed: SEED });
  const user = userEvent.setup();
  await user.click(await screen.findByRole('link', { name: 'New category' }));
  const dialog = await screen.findByRole('dialog', { name: 'New category' });
  return { ...rendered, user, dialog };
}

describe('Category editor', () => {
  it('creates a main Category that appears in the list', async () => {
    const { user, dialog, router } = await openNew();
    expect(within(dialog).getByText('Enter a category name')).toBeVisible();
    expect(within(dialog).getByRole('button', { name: 'Save' })).toBeDisabled();
    await user.type(within(dialog).getByLabelText('Category name'), 'Pets');
    await user.click(within(dialog).getByRole('radio', { name: 'Income' }));
    await user.click(within(dialog).getByRole('button', { name: 'Save' }));
    expect(await screen.findByText('Saved.')).toBeVisible();
    expect(router.state.location.pathname).toBe('/settings/categories');
    expect(await screen.findByRole('link', { name: 'Pets' })).toBeVisible();
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
  });

  it('labels the choice "Level" and creates a Subcategory under its parent', async () => {
    const { user, dialog } = await openNew();
    expect(within(dialog).getByRole('radiogroup', { name: 'Level' })).toBeVisible();
    expect(within(dialog).getByRole('radio', { name: 'Main category' })).toBeChecked();
    await user.click(within(dialog).getByRole('radio', { name: 'Subcategory' }));
    expect(await screen.findByRole('dialog', { name: 'New subcategory' })).toBeVisible();
    await user.type(within(dialog).getByLabelText('Category name'), 'Treats');
    expect(within(dialog).getByText('Choose a parent category')).toBeVisible();
    expect(within(dialog).getByRole('button', { name: 'Save' })).toBeDisabled();
    await user.click(within(dialog).getByRole('button', { name: /Parent category/ }));
    const picker = await screen.findByRole('dialog', { name: 'Select parent category' });
    expect(within(picker).getByText('Choose the main category for this subcategory')).toBeVisible();
    await user.click(within(picker).getByRole('button', { name: 'Zed Pay' }));
    expect(within(dialog).getByRole('radio', { name: 'Income' })).toBeChecked();
    expect(within(dialog).getByRole('radio', { name: 'Income' })).toBeDisabled();
    await user.click(within(dialog).getByRole('button', { name: 'Save' }));
    expect(await screen.findByText('Subcategory Created: Treats → Zed Pay')).toBeVisible();
    const parent = await screen.findByRole('link', { name: 'Zed Pay' });
    expect(
      within(parent.closest('li') as HTMLElement).getByRole('link', { name: 'Treats' }),
    ).toBeVisible();
  });

  it('hides Level when opened for a parent and keeps its Kind', async () => {
    renderApp({ path: '/settings/categories/new?parent=x-pay', seed: SEED });
    const dialog = await screen.findByRole('dialog', { name: 'New subcategory' });
    expect(within(dialog).queryByRole('radiogroup', { name: 'Level' })).not.toBeInTheDocument();
    expect(await within(dialog).findByRole('button', { name: /Zed Pay/ })).toBeVisible();
    expect(within(dialog).getByRole('radio', { name: 'Income' })).toBeChecked();
  });

  it('refuses a main name that already exists, any Kind', async () => {
    const { user, dialog } = await openNew();
    await user.type(within(dialog).getByLabelText('Category name'), ' zed pay ');
    await user.click(within(dialog).getByRole('button', { name: 'Save' }));
    expect(
      await within(dialog).findByText('A category called "zed pay" already exists.'),
    ).toBeVisible();
    expect(screen.getByRole('dialog', { name: 'New category' })).toBeVisible();
  });

  it('refuses a duplicate Subcategory name under the same parent', async () => {
    renderApp({ path: '/settings/categories/new?parent=x-food', seed: SEED });
    const user = userEvent.setup();
    const dialog = await screen.findByRole('dialog', { name: 'New subcategory' });
    await user.type(await within(dialog).findByLabelText('Category name'), 'Zed Coffee');
    await user.click(within(dialog).getByRole('button', { name: 'Save' }));
    expect(
      await within(dialog).findByText('Zed Food already has a subcategory called "Zed Coffee"'),
    ).toBeVisible();
  });

  it('fills an empty name from the chosen icon, and keeps a typed name', async () => {
    const { user, dialog } = await openNew();
    const name = within(dialog).getByLabelText('Category name');
    await user.click(within(dialog).getByRole('button', { name: 'Groceries icon' }));
    expect(name).toHaveValue('Groceries');
    await user.click(within(dialog).getByRole('button', { name: 'Pets icon' }));
    expect(name).toHaveValue('Pets');
    await user.clear(name);
    await user.type(name, 'My own');
    await user.click(within(dialog).getByRole('button', { name: 'Coffee icon' }));
    expect(name).toHaveValue('My own');
    expect(within(dialog).getByRole('button', { name: 'Coffee icon' })).toHaveAttribute(
      'aria-pressed',
      'true',
    );
  });

  it('asks to discard unsaved changes, and leaves a clean editor at once', async () => {
    const { user, dialog, router } = await openNew();
    await user.click(within(dialog).getByRole('button', { name: 'Cancel' }));
    await waitFor(() => {
      expect(router.state.location.pathname).toBe('/settings/categories');
    });
    await user.click(await screen.findByRole('link', { name: 'New category' }));
    const again = await screen.findByRole('dialog', { name: 'New category' });
    await user.type(within(again).getByLabelText('Category name'), 'Draft');
    await user.click(within(again).getByRole('button', { name: 'Cancel' }));
    const prompt = await screen.findByRole('dialog', { name: 'Discard changes?' });
    expect(within(prompt).getByText('You have unsaved changes in this category.')).toBeVisible();
    await user.click(within(prompt).getByRole('button', { name: /Keep Editing/ }));
    expect(screen.getByRole('dialog', { name: 'New category' })).toBeVisible();
    await user.click(screen.getByRole('button', { name: 'Cancel' }));
    await user.click(
      within(await screen.findByRole('dialog', { name: 'Discard changes?' })).getByRole('button', {
        name: /Discard/,
      }),
    );
    await waitFor(() => {
      expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    });
    expect(screen.queryByRole('link', { name: 'Draft' })).not.toBeInTheDocument();
  });

  it('edits a saved Category and keeps its Kind fixed', async () => {
    renderApp({ path: '/settings/categories/x-food', seed: SEED });
    const user = userEvent.setup();
    const dialog = await screen.findByRole('dialog', { name: 'Edit category' });
    expect(within(dialog).queryByRole('radiogroup', { name: 'Level' })).not.toBeInTheDocument();
    const name = await within(dialog).findByLabelText('Category name');
    expect(name).toHaveValue('Zed Food');
    await user.click(within(dialog).getByRole('button', { name: 'Clothing icon' }));
    expect(name).toHaveValue('Zed Food');
    await user.clear(name);
    await user.type(name, 'Zed Eats');
    await user.click(within(dialog).getByRole('button', { name: 'Save' }));
    expect(await screen.findByRole('link', { name: 'Zed Eats' })).toBeVisible();
  });

  it('edits a Subcategory with its parent shown', async () => {
    renderApp({ path: '/settings/categories/x-coffee', seed: SEED });
    const dialog = await screen.findByRole('dialog', { name: 'Edit subcategory' });
    expect(await within(dialog).findByRole('button', { name: /Zed Food/ })).toBeEnabled();
  });

  it('reports an unknown Category and goes back to the list', async () => {
    const { router } = renderApp({ path: '/settings/categories/nope', seed: SEED });
    const user = userEvent.setup();
    expect(await screen.findByText('Could not open the category.')).toBeVisible();
    await user.click(screen.getByRole('button', { name: 'Back to categories' }));
    await waitFor(() => {
      expect(router.state.location.pathname).toBe('/settings/categories');
    });
  });

  it('shows no failure text while the save is retrying', async () => {
    const { user, dialog } = await openEdit(controlledStart([...SEED, FAIL_UPDATES]).start);
    await user.click(within(dialog).getByRole('button', { name: 'Save' }));
    expect(await screen.findByText('1 change not saved. Retrying…')).toBeVisible();
    expect(screen.queryByText("Couldn't save Zed Eats. Nothing was changed.")).toBeNull();
  });

  it('shows the failure text when the save is refused', async () => {
    const c = controlledStart(SEED);
    const { user, dialog } = await openEdit(c.start);
    c.stop();
    await user.click(within(dialog).getByRole('button', { name: 'Save' }));
    expect(await screen.findByText("Couldn't save Zed Eats. Nothing was changed.")).toBeVisible();
  });
});
