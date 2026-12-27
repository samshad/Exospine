import { budgetStatement, testBudget } from '@/db/testing/budget-fixture';
import {
  accountStatement,
  bookSeed,
  categorySeed,
  testAccount,
  testBook,
  testCategory,
} from '@/db/testing';
import type { AccountId, BookId, BudgetId, CategoryId } from '@/domain';
import { screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it } from 'vitest';

import { ONBOARDED, renderApp } from './helpers/render-app';

const budget = (over: Parameters<typeof testBudget>[0]) =>
  budgetStatement(testBudget({ id: 'b1' as BudgetId, ...over }));

describe('Budget usage messages', () => {
  it('tells an Account a budget uses it', async () => {
    renderApp({
      path: '/accounts/travel',
      seed: [
        ...ONBOARDED,
        accountStatement(testAccount({ id: 'travel' as AccountId, name: 'Travel' })),
        budget({ accountIds: ['travel' as AccountId] }),
      ],
    });
    const user = userEvent.setup();
    await screen.findByRole('heading', { name: 'Travel', level: 1 });
    await user.click(await screen.findByRole('button', { name: "Why can't I delete?" }));
    const dialog = await screen.findByRole('dialog', { name: 'Can\'t delete "Travel"' });
    expect(within(dialog).getByText('1 budget uses it.')).toBeVisible();
  });

  it('tells a Category a budget uses it', async () => {
    renderApp({
      path: '/settings/categories/x-rent',
      seed: [
        ...ONBOARDED,
        ...categorySeed([testCategory({ id: 'x-rent' as CategoryId, name: 'Zed Rent' })]),
        budget({ includedCategoryIds: ['x-rent' as CategoryId] }),
      ],
    });
    const user = userEvent.setup();
    await screen.findByRole('dialog', { name: 'Edit category' });
    await screen.findByLabelText('Category name');
    await user.click(screen.getByRole('button', { name: 'Delete' }));
    const dialog = await screen.findByRole('dialog', { name: 'Can\'t delete "Zed Rent"' });
    expect(within(dialog).getByText('1 budget uses it.')).toBeVisible();
  });

  it('tells a Book a budget uses it', async () => {
    renderApp({
      path: '/settings/books/b-beta',
      seed: [
        ...ONBOARDED,
        ...bookSeed([testBook({ id: 'b-beta' as BookId, name: 'Beta Shop', sortOrder: 2 })]),
        budget({ bookId: 'b-beta' as BookId }),
      ],
    });
    const user = userEvent.setup();
    await screen.findByRole('dialog', { name: 'Edit Book' });
    await user.click(await screen.findByRole('button', { name: 'Delete' }));
    const dialog = await screen.findByRole('dialog', { name: 'Can\'t delete "Beta Shop"' });
    expect(within(dialog).getByText('1 budget uses it.')).toBeVisible();
  });
});
