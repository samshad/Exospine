import { categorySeed, savedTitleSeed, testCategory, testSavedTitle } from '@/db/testing';
import type { CategoryId, SavedTitleId } from '@/domain';
import { screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it } from 'vitest';

import { ONBOARDED, renderApp } from './helpers/render-app';

const cat = (text: string) => text as CategoryId;
const st = (text: string) => text as SavedTitleId;

const SEED = [
  ...ONBOARDED,
  ...categorySeed([
    testCategory({ id: cat('c-food'), name: 'Food', sortOrder: 0 }),
    testCategory({ id: cat('c-coffee'), name: 'Coffee', parentId: cat('c-food') }),
  ]),
  ...savedTitleSeed([
    testSavedTitle({
      id: st('t-lost-sub'),
      pattern: 'Starbucks',
      categoryId: cat('c-food'),
      subcategoryId: cat('c-missing-sub'),
    }),
    testSavedTitle({
      id: st('t-lost-cat'),
      pattern: 'Orphan',
      categoryId: cat('c-missing-cat'),
      subcategoryId: null,
    }),
  ]),
];

describe('Saved Title with a lost Subcategory (A7, #863)', () => {
  it('shows the lost Subcategory message when saving a rule whose Subcategory no longer exists', async () => {
    const user = userEvent.setup();
    renderApp({ path: '/settings/saved-titles/t-lost-sub', seed: SEED });
    const dialog = await screen.findByRole('dialog', { name: 'Edit Saved Title' });
    await within(dialog).findByLabelText('Title');
    await user.click(within(dialog).getByRole('button', { name: /^Save$/ }));

    expect(
      await within(dialog).findByText('This Subcategory no longer exists. Choose another.'),
    ).toBeVisible();
    expect(within(dialog).queryByText('Choose a category.')).not.toBeInTheDocument();
  });

  it('keeps the existing Choose a category text for a lost Category', async () => {
    const user = userEvent.setup();
    renderApp({ path: '/settings/saved-titles/t-lost-cat', seed: SEED });
    const dialog = await screen.findByRole('dialog', { name: 'Edit Saved Title' });
    await within(dialog).findByLabelText('Title');
    await user.click(within(dialog).getByRole('button', { name: /^Save$/ }));

    expect(await within(dialog).findByText('Choose a category.')).toBeVisible();
    expect(
      within(dialog).queryByText('This Subcategory no longer exists. Choose another.'),
    ).not.toBeInTheDocument();
  });
});
