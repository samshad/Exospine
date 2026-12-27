import type { Statement } from '@/db';
import { accountStatement, categorySeed, testAccount, testCategory } from '@/db/testing';
import type { AccountId, CategoryId } from '@/domain';
import { screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it } from 'vitest';

import { controlledStart } from './helpers/controlled-start';
import { ONBOARDED, renderApp } from './helpers/render-app';

const FAILED_TEXT = "Couldn't save the new order. Try again.";

const account = (id: string, name: string, sort: number): Statement =>
  accountStatement(testAccount({ id: id as AccountId, name, sortOrder: sort }));

const ACCOUNTS = [...ONBOARDED, account('a', 'Alpha', 1), account('b', 'Bravo', 2)];
const CATEGORIES = [
  ...ONBOARDED,
  ...categorySeed([
    testCategory({ id: 'c-a' as CategoryId, name: 'Alpha Cat', sortOrder: 20 }),
    testCategory({ id: 'c-b' as CategoryId, name: 'Bravo Cat', sortOrder: 21 }),
  ]),
];

const failUpdates = (table: string): Statement => ({
  sql: `CREATE TRIGGER t BEFORE UPDATE ON ${table} BEGIN SELECT RAISE(ABORT, 'disk full'); END`,
  params: [],
});

async function moveAndDone(
  path: string,
  start: () => ReturnType<ReturnType<typeof controlledStart>['start']>,
  handle: string,
) {
  renderApp({ path, start });
  const user = userEvent.setup();
  if (path === '/settings/categories') {
    await user.click(await screen.findByRole('button', { name: 'Reorder' }));
  }
  const row = await screen.findByRole('button', { name: handle });
  row.focus();
  await user.keyboard('{ArrowDown}');
  return user;
}

describe('Reorder Done while the save is not finished', () => {
  it('shows no failure text while the Account order save is retrying, and the banner counts it', async () => {
    const user = await moveAndDone(
      '/accounts/manage',
      controlledStart([...ACCOUNTS, failUpdates('accounts')]).start,
      'Reorder Alpha',
    );
    await user.click(screen.getByRole('button', { name: 'Done' }));
    expect(await screen.findByText('1 change not saved. Retrying…')).toBeVisible();
    expect(screen.queryByText(FAILED_TEXT)).toBeNull();
  });

  it('shows the failure text when the Account order save is refused', async () => {
    const c = controlledStart(ACCOUNTS);
    const user = await moveAndDone('/accounts/manage', c.start, 'Reorder Alpha');
    c.stop();
    await user.click(screen.getByRole('button', { name: 'Done' }));
    expect(await screen.findByText(FAILED_TEXT)).toBeVisible();
  });

  it('shows no failure text while the Category order save is retrying', async () => {
    const user = await moveAndDone(
      '/settings/categories',
      controlledStart([...CATEGORIES, failUpdates('categories')]).start,
      'Reorder Alpha Cat',
    );
    await user.click(screen.getByRole('button', { name: 'Done' }));
    expect(await screen.findByText('1 change not saved. Retrying…')).toBeVisible();
    expect(screen.queryByText(FAILED_TEXT)).toBeNull();
  });
});
