/** What the screen says of a Category merge that waited and was not done after all (#738). */
import type { Statement } from '@/db';
import { categorySeed, testCategory } from '@/db/testing';
import type { CategoryId } from '@/domain';
import { screen, waitFor, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { KEPT_LINE, openKeptApp } from './helpers/kept-app';

beforeEach(() => {
  vi.useFakeTimers({ shouldAdvanceTime: true, toFake: ['Date'] });
});
afterEach(() => {
  vi.useRealTimers();
});

const FAILED = 'Could not merge categories';
const category = (id: string, name: string) => testCategory({ id: id as CategoryId, name });
const dropTarget: Statement = { sql: "DELETE FROM categories WHERE id = 'x-food'" };
const editCategories: Statement = { sql: 'UPDATE categories SET updated_at = updated_at + 1' };

/** "Zed Pets" is merged into "Zed Food" while storage refuses writes: the merge waits. */
async function openWaiting() {
  const app = await openKeptApp('/settings/categories/x-pets', [
    ...categorySeed([category('x-food', 'Zed Food'), category('x-pets', 'Zed Pets')]),
  ]);
  await app.user.click(await screen.findByRole('button', { name: 'Actions' }));
  await app.user.click(await screen.findByRole('menuitem', { name: 'Merge Category…' }));
  const picker = await screen.findByRole('dialog', { name: 'Merge "Zed Pets" into' });
  await app.user.click(within(picker).getByRole('button', { name: 'Zed Food' }));
  const confirm = await screen.findByRole('dialog', { name: 'Merge into "Zed Food"?' });
  const merge = within(confirm).getByRole('button', { name: 'Merge' });
  await waitFor(() => {
    expect(merge).toBeEnabled();
  });
  app.refuse();
  await app.user.click(merge);
  await screen.findByText(KEPT_LINE);
  expect(screen.queryByText(FAILED)).toBeNull();
  return app;
}

describe.each([
  ['on the page', false],
  ['with the page left', true],
])('a Category merge that waited, %s', (_name, left) => {
  it.each([
    ['is refused: the category is gone', [dropTarget], undefined, 'The category no longer exists.'],
    ['is held back every time', [], editCategories, 'Not saved.'],
  ])('%s', async (_case, meanwhile, before, line) => {
    const app = await openWaiting();
    if (left) await app.go('/accounts');
    await app.meanwhile(meanwhile);
    app.changeBefore(before ?? { sql: 'DELETE FROM entries WHERE 0' });
    await app.retry();
    expect(await screen.findByText(line)).toBeVisible();
    expect(screen.getAllByText(FAILED)).toHaveLength(1);
    expect(screen.queryByText(/^Merged/)).toBeNull();
    expect(screen.queryByText(KEPT_LINE)).toBeNull();
    expect(await app.query("SELECT 1 FROM categories WHERE id = 'x-pets'")).toHaveLength(1);
    expect(app.unsavedAtNextStart()).toBe('0');
  });
});
