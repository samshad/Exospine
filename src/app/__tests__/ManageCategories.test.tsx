import { categorySeed, testCategory } from '@/db/testing';
import type { CategoryId } from '@/domain';
import { act, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it } from 'vitest';

import { controlledStart } from './helpers/controlled-start';
import { ONBOARDED, renderApp } from './helpers/render-app';

const id = (text: string) => text as CategoryId;

const SEED = [
  ...ONBOARDED,
  ...categorySeed([
    testCategory({ id: id('x-food'), name: 'Zed Food', sortOrder: 0 }),
    testCategory({ id: id('x-coffee'), name: 'Zed Coffee', parentId: id('x-food') }),
    testCategory({ id: id('x-old'), name: 'Zed Old', isArchived: true }),
    testCategory({ id: id('x-sub'), name: 'Zed Snack', parentId: id('x-food'), isArchived: true }),
  ]),
];

describe('Manage Categories', () => {
  it('shows Expense and Income, with Subcategories indented under their main', async () => {
    renderApp({ path: '/settings/categories', seed: SEED });
    expect(
      await screen.findByRole('heading', { level: 1, name: 'Manage Categories' }),
    ).toBeVisible();
    expect(screen.getByText('Groups, subcategories & icons')).toBeVisible();
    expect(await screen.findByRole('heading', { name: 'Expense' })).toBeVisible();
    expect(screen.getByRole('heading', { name: 'Income' })).toBeVisible();
    const main = screen.getByRole('link', { name: 'Zed Food' });
    const nested = within(main.closest('li') as HTMLElement).getByRole('link', {
      name: 'Zed Coffee',
    });
    expect(nested.closest('ul')).not.toBe(main.closest('ul'));
    expect(main).toHaveAttribute('href', '/settings/categories/x-food');
    expect(screen.getByRole('link', { name: 'New category' })).toHaveAttribute(
      'href',
      '/settings/categories/new',
    );
    expect(screen.getByRole('button', { name: 'Reorder' })).toBeVisible();
  });

  it('keeps Archived collapsed until pressed, and lists a Subcategory as its path', async () => {
    renderApp({ path: '/settings/categories', seed: SEED });
    const toggle = await screen.findByRole('button', { name: 'Archived (2)' });
    expect(toggle).toHaveAttribute('aria-expanded', 'false');
    expect(screen.queryByRole('link', { name: 'Zed Old' })).not.toBeInTheDocument();
    await userEvent.click(toggle);
    expect(screen.getByRole('link', { name: 'Zed Old' })).toHaveAttribute(
      'href',
      '/settings/categories/x-old',
    );
    expect(screen.getByRole('link', { name: 'Zed Food › Zed Snack' })).toBeVisible();
  });

  it('hides the Archived section and shows empty texts when there is nothing to list', async () => {
    renderApp({
      path: '/settings/categories',
      seed: [
        ...ONBOARDED,
        {
          sql: 'DELETE FROM categories',
        },
      ],
    });
    expect(await screen.findByText('No expense categories yet.')).toBeVisible();
    expect(screen.getByText('No income categories yet.')).toBeVisible();
    expect(screen.queryByRole('button', { name: /^Archived/ })).not.toBeInTheDocument();
  });

  it('says the categories could not load and shows them after Retry', async () => {
    const user = userEvent.setup();
    const controlled = controlledStart(SEED);
    controlled.control.failReads = /FROM categories/;
    renderApp({ path: '/settings/categories', start: controlled.start });

    expect(await screen.findByText('Could not load your categories.')).toBeInTheDocument();
    expect(screen.queryByRole('link', { name: 'Zed Food' })).not.toBeInTheDocument();
    controlled.control.failReads = null;
    await act(async () => {
      await user.click(screen.getByRole('button', { name: 'Retry' }));
    });

    expect(await screen.findByRole('link', { name: 'Zed Food' })).toBeVisible();
    expect(screen.queryByText('Could not load your categories.')).not.toBeInTheDocument();
  });
});
