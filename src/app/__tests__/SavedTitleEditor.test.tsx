import { categorySeed, savedTitleSeed, testCategory, testSavedTitle } from '@/db/testing';
import type { StartupResult } from '@/db';
import type { CategoryId, SavedTitleId } from '@/domain';
import { act, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it } from 'vitest';

import { controlledStart } from './helpers/controlled-start';
import { ONBOARDED, renderApp } from './helpers/render-app';

const cat = (text: string) => text as CategoryId;
const st = (text: string) => text as SavedTitleId;

const SEED = [
  ...ONBOARDED,
  ...categorySeed([
    testCategory({ id: cat('c-food'), name: 'Food', sortOrder: 0 }),
    testCategory({ id: cat('c-coffee'), name: 'Coffee', parentId: cat('c-food') }),
    testCategory({ id: cat('c-lunch'), name: 'Lunch', parentId: cat('c-food'), sortOrder: 1 }),
    testCategory({ id: cat('c-fun'), name: 'Fun', sortOrder: 1 }),
    testCategory({ id: cat('c-pay'), name: 'Pay', kind: 'income', sortOrder: 2 }),
    testCategory({ id: cat('c-old'), name: 'Old', sortOrder: 3, isArchived: true }),
  ]),
  ...savedTitleSeed([
    testSavedTitle({
      id: st('t-star'),
      pattern: 'Starbucks',
      categoryId: cat('c-food'),
      subcategoryId: cat('c-coffee'),
    }),
    testSavedTitle({ id: st('t-apple'), pattern: 'Apple', categoryId: cat('c-fun') }),
    testSavedTitle({ id: st('t-kiosk'), pattern: 'Kiosk', categoryId: cat('c-old') }),
  ]),
];

async function pick(user: ReturnType<typeof userEvent.setup>, label: string, option: string) {
  await user.click(screen.getByRole('combobox', { name: label }));
  await user.click(await screen.findByRole('option', { name: option }));
}

const FAIL_UPDATES = {
  sql: "CREATE TRIGGER t BEFORE UPDATE ON saved_titles BEGIN SELECT RAISE(ABORT, 'disk full'); END",
  params: [],
};

async function openEdit(start: () => Promise<StartupResult>) {
  const user = userEvent.setup();
  renderApp({ path: '/settings/saved-titles/t-star', start });
  const dialog = await screen.findByRole('dialog', { name: 'Edit Saved Title' });
  const title = await within(dialog).findByLabelText('Title');
  await user.clear(title);
  await user.type(title, 'Starbucks Reserve');
  return { user, dialog };
}

async function open(path: string, title: string) {
  const user = userEvent.setup();
  renderApp({ path, seed: SEED });
  const dialog = await screen.findByRole('dialog', { name: title });
  await screen.findByLabelText('Title');
  return { user, dialog };
}

describe('Saved Title editor', () => {
  it('adds a rule and the list shows it', async () => {
    const { user, dialog } = await open('/settings/saved-titles/new', 'New Saved Title');
    expect(within(dialog).getByPlaceholderText('e.g. Starbucks')).toBeVisible();
    await user.type(within(dialog).getByLabelText('Title'), '  Corner Cafe ');
    await user.click(within(dialog).getByRole('radio', { name: 'Exact' }));
    await pick(user, 'Category', 'Food');
    await pick(user, 'Subcategory', 'Lunch');
    await user.click(within(dialog).getByRole('button', { name: /^Save$/ }));
    expect(await screen.findByText('Saved.')).toBeVisible();
    const main = within(await screen.findByRole('main'));
    const row = await main.findByRole('link', { name: /Corner Cafe/ });
    expect(row).toHaveTextContent('Corner CafeExactFood › Lunch');
  });

  it('asks for a title and a category', async () => {
    const { user, dialog } = await open('/settings/saved-titles/new', 'New Saved Title');
    await user.click(within(dialog).getByRole('button', { name: /^Save$/ }));
    expect(await screen.findByText('Enter a title.')).toBeVisible();
    expect(screen.getByText('Choose a category.')).toBeVisible();
  });

  it('offers active main Categories grouped by kind, and Subcategories of the chosen one', async () => {
    const { user, dialog } = await open('/settings/saved-titles/new', 'New Saved Title');
    await user.click(within(dialog).getByRole('combobox', { name: 'Category' }));
    const names = (await screen.findAllByRole('option')).map((o) => o.textContent);
    expect(names).toEqual(expect.arrayContaining(['Food', 'Fun', 'Pay']));
    expect(names).not.toContain('Old');
    expect(names).not.toContain('Coffee');
    expect(names.indexOf('Fun')).toBeLessThan(names.indexOf('Salary'));
    expect(screen.getByText('Expense')).toBeVisible();
    expect(screen.getByText('Income')).toBeVisible();
    await user.click(screen.getByRole('option', { name: 'Food' }));
    await user.click(within(dialog).getByRole('combobox', { name: 'Subcategory' }));
    expect((await screen.findAllByRole('option')).map((o) => o.textContent)).toEqual([
      'None',
      'Coffee',
      'Lunch',
    ]);
  });

  it('resets the Subcategory when the Category changes', async () => {
    const { user, dialog } = await open('/settings/saved-titles/t-star', 'Edit Saved Title');
    const sub = within(dialog).getByRole('combobox', { name: 'Subcategory' });
    expect(sub).toHaveTextContent('Coffee');
    await pick(user, 'Category', 'Fun');
    expect(sub).toHaveTextContent('None');
    await pick(user, 'Category', 'Food');
    expect(sub).toHaveTextContent('None');
  });

  it('edits a rule in place and the list shows the change', async () => {
    const { user, dialog } = await open('/settings/saved-titles/t-star', 'Edit Saved Title');
    expect(within(dialog).getByLabelText('Title')).toHaveValue('Starbucks');
    await user.clear(within(dialog).getByLabelText('Title'));
    await user.type(within(dialog).getByLabelText('Title'), 'Starbucks Reserve');
    await user.click(within(dialog).getByRole('button', { name: /^Save$/ }));
    expect(await screen.findByText('Saved.')).toBeVisible();
    expect(
      await within(await screen.findByRole('main')).findByRole('link', {
        name: /Starbucks Reserve/,
      }),
    ).toHaveTextContent('Starbucks ReserveFood › Coffee');
  });

  it('shows the duplicate message and Edit it opens that rule with no discard prompt', async () => {
    const { user, dialog } = await open('/settings/saved-titles/new', 'New Saved Title');
    await user.type(within(dialog).getByLabelText('Title'), ' STARBUCKS ');
    await pick(user, 'Category', 'Fun');
    await user.click(within(dialog).getByRole('button', { name: /^Save$/ }));
    expect(await screen.findByText(/A Saved Title for "Starbucks" already exists/)).toBeVisible();
    await user.click(screen.getByRole('link', { name: 'Edit it' }));
    expect(await screen.findByRole('dialog', { name: 'Edit Saved Title' })).toBeVisible();
    expect(screen.queryByRole('dialog', { name: 'Discard changes?' })).not.toBeInTheDocument();
    // The editor reset: it shows the stored rule, not the typed draft.
    await waitFor(() => {
      expect(screen.getByLabelText('Title')).toHaveValue('Starbucks');
    });
    expect(screen.getByRole('combobox', { name: 'Category' })).toHaveTextContent('Food');
    // The opened editor still guards its own unsaved changes.
    await user.type(screen.getByLabelText('Title'), ' Reserve');
    await user.keyboard('{Escape}');
    expect(await screen.findByRole('dialog', { name: 'Discard changes?' })).toBeVisible();
  });

  it('asks to discard on Back', async () => {
    const user = userEvent.setup();
    const { router } = renderApp({ path: '/settings/saved-titles', seed: SEED });
    await user.click(await screen.findByRole('link', { name: 'Add title' }));
    await user.type(await screen.findByLabelText('Title'), 'Draft');
    await act(async () => {
      await router.navigate(-1);
    });
    expect(await screen.findByRole('dialog', { name: 'Discard changes?' })).toBeVisible();
    expect(screen.getByLabelText('Title')).toHaveValue('Draft');
  });

  it('keeps an archived stored Category and saves with it', async () => {
    const { user, dialog } = await open('/settings/saved-titles/t-kiosk', 'Edit Saved Title');
    expect(within(dialog).getByRole('combobox', { name: 'Category' })).toHaveTextContent('Old');
    await user.type(within(dialog).getByLabelText('Title'), ' Two');
    await user.click(within(dialog).getByRole('button', { name: /^Save$/ }));
    expect(await screen.findByText('Saved.')).toBeVisible();
    expect(
      await within(await screen.findByRole('main')).findByRole('link', { name: /Kiosk Two/ }),
    ).toBeVisible();
  });

  it('asks to discard on Cancel and Escape, and leaves a clean editor at once', async () => {
    const { user, dialog } = await open('/settings/saved-titles/new', 'New Saved Title');
    await user.type(within(dialog).getByLabelText('Title'), 'Draft');
    await user.click(within(dialog).getByRole('button', { name: 'Cancel' }));
    const prompt = await screen.findByRole('dialog', { name: 'Discard changes?' });
    expect(within(prompt).getByText('You have unsaved changes in this Saved Title.')).toBeVisible();
    await user.click(within(prompt).getByRole('button', { name: /Keep Editing/ }));
    expect(screen.getByRole('dialog', { name: 'New Saved Title' })).toBeVisible();
    await user.keyboard('{Escape}');
    await user.click(
      within(await screen.findByRole('dialog', { name: 'Discard changes?' })).getByRole('button', {
        name: /Discard/,
      }),
    );
    await waitFor(() => {
      expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    });
    const clean = await open('/settings/saved-titles/t-apple', 'Edit Saved Title');
    await clean.user.click(within(clean.dialog).getByRole('button', { name: 'Cancel' }));
    await waitFor(() => {
      expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    });
  });

  it('says so when the rule cannot be found', async () => {
    renderApp({ path: '/settings/saved-titles/missing', seed: SEED });
    expect(await screen.findByText('Could not open the Saved Title.')).toBeVisible();
  });

  it('shows no failure text while the save is retrying', async () => {
    const { user, dialog } = await openEdit(controlledStart([...SEED, FAIL_UPDATES]).start);
    await user.click(within(dialog).getByRole('button', { name: /^Save$/ }));
    expect(await screen.findByText('1 change not saved. Retrying…')).toBeVisible();
    expect(screen.queryByText("Couldn't save Starbucks Reserve. Nothing was changed.")).toBeNull();
  });

  it('shows the failure text when the save is refused', async () => {
    const c = controlledStart(SEED);
    const { user, dialog } = await openEdit(c.start);
    c.stop();
    await user.click(within(dialog).getByRole('button', { name: /^Save$/ }));
    expect(
      await screen.findByText("Couldn't save Starbucks Reserve. Nothing was changed."),
    ).toBeVisible();
  });
});
