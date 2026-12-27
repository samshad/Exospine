/** What the screen tells of a merge that could not be checked, or was not done (#738). */
import { accountStatement, categorySeed, testAccount, testCategory } from '@/db/testing';
import type { AccountId, CategoryId } from '@/domain';
import { screen, waitFor, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { KEPT_LINE, openKeptApp } from './helpers/kept-app';

beforeEach(() => {
  vi.useFakeTimers({ shouldAdvanceTime: true, toFake: ['Date'] });
});
afterEach(() => {
  vi.useRealTimers();
});

const category = (id: string, name: string) => testCategory({ id: id as CategoryId, name });
const account = (id: string, name: string) =>
  testAccount({ id: id as AccountId, name, isDefault: false });

const ACCOUNTS = {
  kind: 'accounts',
  path: '/accounts/x-pets',
  seed: [account('x-food', 'Zed Food'), account('x-pets', 'Zed Pets')].map(accountStatement),
  open: ['Merge into…'],
  picker: 'Merge "Zed Pets" into',
  target: /Zed Food/,
  title: 'Merge into "Zed Food"?',
};

const MERGES = [
  {
    kind: 'categories',
    path: '/settings/categories/x-pets',
    seed: categorySeed([category('x-food', 'Zed Food'), category('x-pets', 'Zed Pets')]),
    open: ['Actions', 'Merge Category…'],
    picker: 'Merge "Zed Pets" into',
    target: /Zed Food/,
    title: 'Merge into "Zed Food"?',
  },
  ACCOUNTS,
];

/** Opens the page and goes up to the last button of the merge. */
async function openMerge(merge: (typeof MERGES)[number]) {
  const app = await openKeptApp(merge.path, merge.seed);
  const [first = '', item] = merge.open;
  await app.user.click(await screen.findByRole('button', { name: first }));
  if (item !== undefined) await app.user.click(await screen.findByRole('menuitem', { name: item }));
  const picker = await screen.findByRole('dialog', { name: merge.picker });
  await app.user.click(within(picker).getByRole('button', { name: merge.target }));
  const confirm = await screen.findByRole('dialog', { name: merge.title });
  const press = within(confirm).getByRole('button', { name: 'Merge' });
  await waitFor(() => {
    expect(press).toBeEnabled();
  });
  return { app, press };
}

it('a merge of accounts whose target went just before it is told as gone, never as merged', async () => {
  const { app, press } = await openMerge(ACCOUNTS);
  app.changeBefore({ sql: "DELETE FROM accounts WHERE id = 'x-food'" });
  await app.user.click(press);
  expect(await screen.findByText('Could not merge accounts')).toBeVisible();
  expect(screen.getByText('The account no longer exists.')).toBeVisible();
  expect(screen.queryByText(/^Merged into/)).toBeNull();
});

describe.each(MERGES)('a merge of $kind that could not be checked', (merge) => {
  const line = `Couldn't check if the merge was saved. Look at your ${merge.kind} before you merge again.`;

  it.each([
    ['somebody waits on', false],
    ['that was kept', true],
  ])('%s shows the line alone', async (_name, kept) => {
    const { app, press } = await openMerge(merge);
    app.failNext(Infinity, 'SELECT deleted_at FROM delete_markers');
    if (kept) app.refuse();
    await app.user.click(press);
    if (kept) {
      await screen.findByText(KEPT_LINE);
      app.changeBefore({ sql: 'DELETE FROM entries WHERE 0' });
      await app.retry();
    }
    expect(await screen.findByText(line, {}, { timeout: 4000 })).toBeVisible();
    expect(screen.queryByText(`Could not merge ${merge.kind}`)).toBeNull();
  });
});
