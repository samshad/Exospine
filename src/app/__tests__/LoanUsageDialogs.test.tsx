import {
  accountStatement,
  bookSeed,
  categorySeed,
  entrySeed,
  loanStatement,
  testAccount,
  testBook,
  testCategory,
  testLoan,
} from '@/db/testing';
import { deleteBundleStatements } from '@/db/repositories/recently-deleted-repository';
import {
  type AccountId,
  type BookId,
  buildDeleteBundle,
  type CategoryId,
  utcMillis,
} from '@/domain';
import { screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { entryTarget, lunch } from './helpers/bin-app';
import { ONBOARDED, renderApp } from './helpers/render-app';
import { startClock } from './helpers/schedule-app';

const travel = 'travel' as AccountId;

const width = window.innerWidth;
beforeEach(() => {
  startClock();
  window.innerWidth = 360;
});
afterEach(() => {
  vi.useRealTimers();
  window.innerWidth = width;
});

describe('Loan usage in delete dialogs (story 104)', () => {
  it('tells an Account a loan uses it', async () => {
    renderApp({
      path: '/accounts/travel',
      seed: [
        ...ONBOARDED,
        accountStatement(testAccount({ id: travel, name: 'Travel' })),
        loanStatement(testLoan({ accountId: travel })),
      ],
    });
    const user = userEvent.setup();
    await screen.findByRole('heading', { name: 'Travel', level: 1 });
    await user.click(await screen.findByRole('button', { name: "Why can't I delete?" }));
    const dialog = await screen.findByRole('dialog', { name: 'Can\'t delete "Travel"' });
    expect(within(dialog).getByText('1 loan uses it.')).toBeVisible();
  });

  it('keeps the loan line for an Account a loan uses that also has a deleted entry', async () => {
    const gone = lunch('d1', { accountId: travel });
    const bundle = buildDeleteBundle([entryTarget(gone)], utcMillis(Date.now() - 1000), 'grp-d1');
    renderApp({
      path: '/accounts/travel',
      seed: [
        ...ONBOARDED,
        accountStatement(testAccount({ id: travel, name: 'Travel' })),
        loanStatement(testLoan({ accountId: travel })),
        ...entrySeed([gone]),
        ...deleteBundleStatements(bundle),
      ],
    });
    const user = userEvent.setup();
    await screen.findByRole('heading', { name: 'Travel', level: 1 });
    await user.click(await screen.findByRole('button', { name: "Why can't I delete?" }));
    const dialog = await screen.findByRole('dialog', { name: 'Can\'t delete "Travel"' });
    expect(
      within(dialog).getByText('1 loan and 1 deleted entry in Recently Deleted use it.'),
    ).toBeVisible();
    expect(
      within(dialog).queryByText('1 deleted entry is waiting in Recently Deleted.'),
    ).not.toBeInTheDocument();
    expect(
      within(dialog).queryByRole('button', { name: 'Delete them for good' }),
    ).not.toBeInTheDocument();
  });

  it('tells a Category a loan uses it', async () => {
    renderApp({
      path: '/settings/categories/x-rent',
      seed: [
        ...ONBOARDED,
        ...categorySeed([testCategory({ id: 'x-rent' as CategoryId, name: 'Zed Rent' })]),
        loanStatement(testLoan({ countedCategoryId: 'x-rent' as CategoryId })),
      ],
    });
    const user = userEvent.setup();
    await screen.findByRole('dialog', { name: 'Edit category' });
    await screen.findByLabelText('Category name');
    await user.click(screen.getByRole('button', { name: 'Delete' }));
    const dialog = await screen.findByRole('dialog', { name: 'Can\'t delete "Zed Rent"' });
    expect(within(dialog).getByText('1 loan uses it.')).toBeVisible();
  });

  it('tells a Book a loan uses it', async () => {
    renderApp({
      path: '/settings/books/b-beta',
      seed: [
        ...ONBOARDED,
        ...bookSeed([testBook({ id: 'b-beta' as BookId, name: 'Beta Shop', sortOrder: 2 })]),
        loanStatement(testLoan({ bookId: 'b-beta' as BookId })),
      ],
    });
    const user = userEvent.setup();
    await screen.findByRole('dialog', { name: 'Edit Book' });
    await user.click(await screen.findByRole('button', { name: 'Delete' }));
    const dialog = await screen.findByRole('dialog', { name: 'Can\'t delete "Beta Shop"' });
    expect(within(dialog).getByText('1 loan uses it.')).toBeVisible();
  });
});
