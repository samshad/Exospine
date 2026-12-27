import {
  accountStatement,
  bookSeed,
  entrySeed,
  testAccount,
  testBook,
  testEntry,
} from '@/db/testing';
import type { StartupResult, Statement } from '@/db';
import { type AccountId, type BookId, type CivilDate, type EntryId, HOME_BOOK_ID } from '@/domain';
import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { memoryStart, ONBOARDED, renderApp } from './helpers/render-app';
import { endChipTest, showBook, startChipTest } from './helpers/tax-chip-seed';

beforeEach(startChipTest);
afterEach(endChipTest);

const SHOP = testBook({ id: 'shop' as BookId, name: 'Shop' });
const SIDE = testBook({ id: 'side' as BookId, name: 'Side job', sortOrder: 2 });

/** Lunch and Dinner sit on a Closed Account; Cash has no default Book, Chequing's is Shop. */
const accounts = (withBooks: boolean): Statement[] => [
  accountStatement(testAccount({ id: 'old' as AccountId, name: 'Old savings', isClosed: true })),
  accountStatement(
    testAccount({
      id: 'chq' as AccountId,
      name: 'Chequing',
      defaultBookId: withBooks ? SHOP.id : null,
    }),
  ),
];
const onOld = (id: string, title: string, bookId: BookId) =>
  testEntry({
    id: id as EntryId,
    title,
    bookId,
    accountId: 'old' as AccountId,
    occurredOn: '2026-12-01' as CivilDate,
  });

const seeded = (entryBook: BookId = HOME_BOOK_ID): Statement[] => [
  ...bookSeed([SHOP, SIDE]),
  ...accounts(true),
  ...entrySeed([onOld('a', 'Lunch', entryBook), onOld('b', 'Dinner', entryBook)]),
];

function start(seed: readonly Statement[]) {
  const opened: Extract<StartupResult, { kind: 'ready' }>['database'][] = [];
  const base = memoryStart([...ONBOARDED, ...seed]);
  renderApp({
    path: '/entries',
    start: async () => {
      const result = await base();
      if (result.kind === 'ready') opened.push(result.database);
      return result;
    },
  });
  const user = userEvent.setup({ advanceTimers: vi.advanceTimersByTime });
  /** The Books of the copies: every row that was not seeded. */
  const copyBooks = async () =>
    (
      await opened[0]?.client.query<{ book: string }>(
        "SELECT book_id AS book FROM entries WHERE id NOT IN ('a', 'b')",
      )
    )?.map((row) => row.book);
  return { user, copyBooks };
}

type User = ReturnType<typeof userEvent.setup>;

/** Opens the dialog from the editor of one Entry. */
async function fromEditor(user: User) {
  await user.click(await screen.findByRole('button', { name: /Lunch/ }));
  const editor = await screen.findByRole('dialog', { name: 'Edit entry' });
  await user.click(await within(editor).findByRole('button', { name: 'Copy to account…' }));
  return screen.findByRole('dialog', { name: 'Copy to account' });
}

/** Opens the dialog from the Selection bar, for both Entries. */
async function fromSelection(user: User) {
  await user.click(await screen.findByRole('checkbox', { name: 'Select Lunch' }));
  await user.click(await screen.findByRole('checkbox', { name: 'Select Dinner' }));
  await user.click(await screen.findByRole('button', { name: 'Copy to account…' }));
  return screen.findByRole('dialog', { name: 'Copy to account' });
}

async function pick(user: User, dialog: HTMLElement, option: string) {
  await user.click(within(dialog).getByRole('combobox', { name: 'Account' }));
  await user.click(await screen.findByRole('option', { name: option }));
}

describe.each([
  { from: 'the editor', openDialog: fromEditor, copies: 1 },
  { from: 'the Selection bar', openDialog: fromSelection, copies: 2 },
])('The Book of the copy, from $from', ({ openDialog, copies }) => {
  const all = (book: string) => Array.from({ length: copies }, () => book);

  it('follows the Account, in one live region, and the copy gets that Book', async () => {
    const { user, copyBooks } = start(seeded());
    const dialog = await openDialog(user);
    const line = within(dialog).getByRole('status');
    expect(line).toHaveTextContent(/^Book of the copy: Home$/);
    await pick(user, dialog, 'Chequing · CAD');
    expect(line).toHaveTextContent(/^Book of the copy: Shop$/);
    expect(within(dialog).getByRole('status')).toBe(line);
    await user.click(within(dialog).getByRole('button', { name: 'Copy' }));
    await waitFor(async () => {
      expect(await copyBooks()).toEqual(all('shop'));
    });
  });

  it('names the viewed Book when the Account has no default Book', async () => {
    showBook(SIDE.id);
    const { user, copyBooks } = start(seeded(SIDE.id));
    const dialog = await openDialog(user);
    expect(within(dialog).getByRole('status')).toHaveTextContent(/^Book of the copy: Side job$/);
    await user.click(within(dialog).getByRole('button', { name: 'Copy' }));
    await waitFor(async () => {
      expect(await copyBooks()).toEqual(all('side'));
    });
  });

  it('says nothing until an Account is chosen', async () => {
    const { user } = start([
      ...seeded(),
      { sql: 'UPDATE accounts SET is_default = 0', params: [] },
    ]);
    const dialog = await openDialog(user);
    const line = within(dialog).getByRole('status');
    expect(line).toBeEmptyDOMElement();
    await pick(user, dialog, 'Chequing · CAD');
    expect(line).toHaveTextContent(/^Book of the copy: Shop$/);
  });

  it('says nothing when Home is the only active Book', async () => {
    const { user } = start([
      ...bookSeed([SHOP]),
      { sql: 'UPDATE books SET is_archived = 1 WHERE id = ?', params: [SHOP.id] },
      ...accounts(false),
      ...entrySeed([onOld('a', 'Lunch', HOME_BOOK_ID), onOld('b', 'Dinner', HOME_BOOK_ID)]),
    ]);
    const dialog = await openDialog(user);
    expect(within(dialog).getByRole('combobox', { name: 'Account' })).toHaveTextContent('Cash');
    expect(within(dialog).queryByText(/Book of the copy/)).toBeNull();
  });
});
