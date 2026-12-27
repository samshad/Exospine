import { categorySeed, entrySeed, testCategory, testEntry } from '@/db/testing';
import type { CategoryId, EntryId } from '@/domain';
import { moneyMatch } from '@/test/money-text';
import { screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it } from 'vitest';

import { ONBOARDED, renderApp } from './helpers/render-app';

const cat = (text: string) => text as CategoryId;
const entry = (text: string) => text as EntryId;

const SEED = [
  ...ONBOARDED,
  ...categorySeed([
    testCategory({ id: cat('x-food'), name: 'Zed Food', sortOrder: 20 }),
    testCategory({ id: cat('x-coffee'), name: 'Zed Coffee', parentId: cat('x-food') }),
    testCategory({ id: cat('x-drinks'), name: 'Zed Drinks', sortOrder: 21 }),
    testCategory({ id: cat('x-other'), name: 'Other', parentId: cat('x-drinks') }),
    testCategory({ id: cat('x-other2'), name: 'Other', parentId: cat('x-food'), sortOrder: 1 }),
    testCategory({ id: cat('x-pets'), name: 'Zed Pets', sortOrder: 22 }),
    testCategory({ id: cat('x-pay'), name: 'Zed Pay', kind: 'income', sortOrder: 20 }),
  ]),
  ...entrySeed([
    testEntry({ id: entry('e1'), categoryId: cat('x-food'), subcategoryId: cat('x-coffee') }),
    testEntry({ id: entry('e2'), categoryId: cat('x-pets') }),
  ]),
];

async function openEditor(categoryId: string) {
  const rendered = renderApp({ path: `/settings/categories/${categoryId}`, seed: SEED });
  const user = userEvent.setup();
  const dialog = await screen.findByRole('dialog', { name: /^Edit (sub)?category$/ });
  await within(dialog).findByLabelText('Category name');
  return { ...rendered, user, dialog };
}

async function chooseAction(user: ReturnType<typeof userEvent.setup>, name: string) {
  await user.click(screen.getByRole('button', { name: 'Actions' }));
  await user.click(await screen.findByRole('menuitem', { name }));
}

describe('Level moves', () => {
  it('Make Main Category moves a Subcategory out and its Entries follow', async () => {
    const { user, dialog, router } = await openEditor('x-coffee');
    await chooseAction(user, 'Make Main Category');
    expect(screen.getByRole('dialog', { name: 'Edit category' })).toBeVisible();
    await user.click(within(dialog).getByRole('button', { name: 'Save' }));
    expect(await screen.findByText('Saved.')).toBeVisible();
    await router.navigate('/entries');
    const rows = await screen.findAllByRole('button', { name: moneyMatch('−$12.00') });
    expect(rows.some((row) => row.textContent.includes('Zed Coffee'))).toBe(true);
    expect(rows.some((row) => row.textContent.includes('Zed Food'))).toBe(false);
  });

  it('Make Subcategory is disabled while the Category has Subcategories', async () => {
    const { user } = await openEditor('x-food');
    await user.click(screen.getByRole('button', { name: 'Actions' }));
    expect(await screen.findByRole('menuitem', { name: 'Make Subcategory' })).toHaveAttribute(
      'aria-disabled',
      'true',
    );
    expect(screen.queryByRole('menuitem', { name: 'Make Main Category' })).not.toBeInTheDocument();
  });

  it('Make Subcategory picks a parent and the Entries list shows the new pair', async () => {
    const { user, dialog, router } = await openEditor('x-pets');
    await chooseAction(user, 'Make Subcategory');
    const picker = await screen.findByRole('dialog', { name: 'Select parent category' });
    expect(within(picker).queryByRole('button', { name: 'Zed Pets' })).not.toBeInTheDocument();
    await user.click(within(picker).getByRole('button', { name: 'Zed Food' }));
    expect(screen.getByRole('dialog', { name: 'Edit subcategory' })).toBeVisible();
    await user.click(within(dialog).getByRole('button', { name: 'Save' }));
    expect(await screen.findByText('Saved.')).toBeVisible();
    await router.navigate('/entries');
    const rows = await screen.findAllByRole('button', { name: moneyMatch('−$12.00') });
    expect(rows.some((row) => row.textContent.includes('Zed Food › Zed Pets'))).toBe(true);
  });

  it('moving under a parent of the other Kind shows the Kind switch dialog first', async () => {
    const { user, dialog } = await openEditor('x-coffee');
    await user.click(within(dialog).getByRole('button', { name: /Parent category/ }));
    const picker = await screen.findByRole('dialog', { name: 'Select parent category' });
    await user.click(within(picker).getByRole('button', { name: 'Zed Pay' }));
    await user.click(within(dialog).getByRole('button', { name: 'Save' }));
    const warning = await screen.findByRole('dialog', { name: 'Switch "Zed Coffee" to Income?' });
    expect(within(warning).getByText('1 entry will become a Refund')).toBeVisible();
    await user.click(within(warning).getByRole('button', { name: 'Switch to Income' }));
    expect(await screen.findByText('Saved.')).toBeVisible();
  });

  it('refuses a duplicate name under the new parent', async () => {
    const { user, dialog } = await openEditor('x-other');
    await user.click(within(dialog).getByRole('button', { name: /Parent category/ }));
    const picker = await screen.findByRole('dialog', { name: 'Select parent category' });
    await user.click(within(picker).getByRole('button', { name: 'Zed Food' }));
    await user.click(within(dialog).getByRole('button', { name: 'Save' }));
    expect(
      await within(dialog).findByText('Zed Food already has a subcategory called "Other"'),
    ).toBeVisible();
    expect(screen.queryByText('Saved.')).not.toBeInTheDocument();
  });
});
