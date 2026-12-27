import { type Database, listTaxFilings } from '@/db';
import { bookSeed, entrySeed, testBook, testEntry } from '@/db/testing';
import type { BookId, CivilDate, EntryId } from '@/domain';
import { act, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { useBookScopeStore } from '../state/book-scope-store';
import { controlledStart } from './helpers/controlled-start';
import { memoryStart, ONBOARDED, renderApp } from './helpers/render-app';
import { taxFiling } from './helpers/tax-filing-seed';

const bk = (text: string) => text as BookId;
const ALPHA = testBook({ id: bk('b-alpha'), name: 'Alpha Studio', sortOrder: 1 });
const BETA = testBook({ id: bk('b-beta'), name: 'Beta Shop', sortOrder: 2 });
const OLD = testBook({ id: bk('b-old'), name: 'Old Venture', sortOrder: 3 });
const ACCOUNTS_ON_ALPHA = {
  sql: "UPDATE accounts SET default_book_id = 'b-alpha'",
  params: [],
};
const OLD_ARCHIVED = { sql: "UPDATE books SET is_archived = 1 WHERE id = 'b-old'", params: [] };
const used = (id: string, bookId: string) =>
  testEntry({ id: id as EntryId, bookId: bookId as BookId });

afterEach(() => {
  vi.useRealTimers();
  useBookScopeStore.setState({ scope: { kind: 'all' } });
});

function start(path: string, extra: ReturnType<typeof entrySeed> = []) {
  vi.useFakeTimers({ shouldAdvanceTime: true });
  vi.setSystemTime(new Date('2026-12-12T15:00:00Z'));
  const seed = [
    ...ONBOARDED,
    ...bookSeed([ALPHA, BETA, OLD]),
    ACCOUNTS_ON_ALPHA,
    OLD_ARCHIVED,
    ...extra,
  ];
  const boot = memoryStart(seed);
  const opened: Database[] = [];
  const view = renderApp({
    path,
    start: async () => {
      const result = await boot();
      if (result.kind === 'ready') opened.push(result.database);
      return result;
    },
  });
  return { ...view, opened, user: userEvent.setup({ advanceTimers: vi.advanceTimersByTime }) };
}

describe('Book delete', () => {
  it('deletes at once with no confirm, and Undo brings back the Book and the default Book', async () => {
    const { user, router } = start('/settings/books/b-alpha');
    await screen.findByRole('dialog', { name: 'Edit Book' });
    await user.type(screen.getByLabelText('Name'), ' extra');
    await user.click(screen.getByRole('button', { name: 'Delete' }));
    expect(await screen.findByText('Book deleted')).toBeVisible();
    expect(screen.queryByText(/unsaved changes/)).not.toBeInTheDocument();
    await waitFor(() => {
      expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    });
    const main = within(screen.getByRole('main'));
    expect(main.queryByRole('link', { name: 'Alpha Studio' })).not.toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Undo' }));
    expect(await main.findByRole('link', { name: 'Alpha Studio' })).toBeVisible();
    await act(() => router.navigate('/accounts'));
    // The Book pill on an Account card shows only when its default Book is set again.
    expect(await within(screen.getByRole('main')).findAllByText('Alpha Studio')).not.toHaveLength(
      0,
    );
  });

  it('closes with unsaved edits and never asks "Discard changes?"', async () => {
    const { user } = start('/settings/books/b-alpha');
    await screen.findByRole('dialog', { name: 'Edit Book' });
    await user.type(screen.getByLabelText('Name'), ' extra');
    await user.click(screen.getByRole('button', { name: 'Delete' }));
    expect(await screen.findByText('Book deleted')).toBeVisible();
    expect(screen.queryByRole('dialog', { name: 'Discard changes?' })).toBeNull();
    await waitFor(() => {
      expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    });
  });

  it('shows Could not delete book when the delete was not kept', async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    const c = controlledStart([...ONBOARDED, ...bookSeed([ALPHA])]);
    renderApp({ path: '/settings/books/b-alpha', start: c.start });
    const user = userEvent.setup({ advanceTimers: vi.advanceTimersByTime });
    await screen.findByRole('dialog', { name: 'Edit Book' });
    await screen.findByLabelText('Name');
    c.stop();
    await user.click(screen.getByRole('button', { name: 'Delete' }));
    expect(await screen.findByText('Could not delete book')).toBeVisible();
    expect(screen.queryByText('Book deleted')).toBeNull();
  });

  it('closes quietly, with no toast, when another tab already deleted the Book', async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    const c = controlledStart([...ONBOARDED, ...bookSeed([ALPHA])]);
    renderApp({ path: '/settings/books/b-alpha', start: c.start });
    const user = userEvent.setup({ advanceTimers: vi.advanceTimersByTime });
    await screen.findByRole('dialog', { name: 'Edit Book' });
    await screen.findByLabelText('Name');
    await c.write([{ sql: "DELETE FROM books WHERE id = 'b-alpha'", params: [] }]);
    await user.click(screen.getByRole('button', { name: 'Delete' }));
    await waitFor(() => {
      expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    });
    expect(screen.queryByText('Book deleted')).toBeNull();
    expect(screen.queryByText('Could not delete book')).toBeNull();
  });

  it('shows no failure text while the delete is retrying', async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    const failDeletes = {
      sql: "CREATE TRIGGER t BEFORE DELETE ON books BEGIN SELECT RAISE(ABORT, 'disk full'); END",
      params: [],
    };
    const c = controlledStart([...ONBOARDED, ...bookSeed([ALPHA]), failDeletes]);
    renderApp({ path: '/settings/books/b-alpha', start: c.start });
    const user = userEvent.setup({ advanceTimers: vi.advanceTimersByTime });
    await screen.findByRole('dialog', { name: 'Edit Book' });
    await screen.findByLabelText('Name');
    await user.click(screen.getByRole('button', { name: 'Delete' }));
    expect(await screen.findByText('1 change not saved. Retrying…')).toBeVisible();
    expect(screen.queryByText('Could not delete book')).toBeNull();
    expect(screen.queryByText('Book deleted')).toBeNull();
  });

  it('has no Delete for the Home Book', async () => {
    const { router } = start('/settings/books');
    const main = within(await screen.findByRole('main'));
    // Home is a plain row with no link, so its editor (and Delete) is never offered.
    expect(await main.findByText('Built in')).toBeVisible();
    expect(main.queryByRole('link', { name: /Home/ })).not.toBeInTheDocument();
    expect(main.getByRole('link', { name: 'Alpha Studio' })).toBeVisible();
    expect(screen.queryByRole('button', { name: 'Delete' })).not.toBeInTheDocument();
    // Even typed by hand, the Home editor route shows only the load error, no Delete.
    await act(() => router.navigate('/settings/books/home'));
    expect(await screen.findByText('Could not open the Book.')).toBeVisible();
    expect(screen.queryByRole('button', { name: 'Archive' })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Delete' })).not.toBeInTheDocument();
  });

  it('refuses a Book in use with the count and offers Archive instead', async () => {
    const { user } = start('/settings/books/b-beta', entrySeed([used('e1', 'b-beta')]));
    await screen.findByRole('dialog', { name: 'Edit Book' });
    await user.click(screen.getByRole('button', { name: 'Delete' }));
    const refused = await screen.findByRole('dialog', { name: 'Can\'t delete "Beta Shop"' });
    expect(within(refused).getByText('1 entry uses it.')).toBeVisible();
    // A refusal is not a failure: no error toast (the Cancel test shows the editor stays open).
    expect(screen.queryByText('Could not delete book')).not.toBeInTheDocument();
    await user.click(within(refused).getByRole('button', { name: 'Archive instead' }));
    expect(await screen.findByText('Beta Shop archived')).toBeVisible();
  });

  it('refuses a Book with filings and no Entry, and the archive keeps them', async () => {
    const q2 = { periodStart: '2026-04-01' as CivilDate, periodEnd: '2026-06-30' as CivilDate };
    const { user, opened } = start('/settings/books/b-beta', [
      taxFiling('q2', { ...q2, bookId: bk('b-beta') }),
      taxFiling('q3', { bookId: bk('b-beta') }),
    ]);
    await screen.findByRole('dialog', { name: 'Edit Book' });
    await user.click(screen.getByRole('button', { name: 'Delete' }));
    const refused = await screen.findByRole('dialog', { name: 'Can\'t delete "Beta Shop"' });
    expect(within(refused).getByText('2 tax filings use it.')).toBeVisible();
    await user.click(within(refused).getByRole('button', { name: 'Archive instead' }));
    expect(await screen.findByText('Beta Shop archived')).toBeVisible();
    const [database] = opened;
    if (database === undefined) throw new Error('database did not start');
    const filings = await listTaxFilings(database.client);
    expect(filings.map((filing) => [filing.id, filing.bookId]).sort()).toEqual([
      ['q2', 'b-beta'],
      ['q3', 'b-beta'],
    ]);
  });

  it('keeps the editor open on Cancel of the refused dialog', async () => {
    const { user } = start('/settings/books/b-beta', entrySeed([used('e1', 'b-beta')]));
    await screen.findByRole('dialog', { name: 'Edit Book' });
    await user.click(screen.getByRole('button', { name: 'Delete' }));
    const refused = await screen.findByRole('dialog', { name: 'Can\'t delete "Beta Shop"' });
    await user.click(within(refused).getByRole('button', { name: 'Cancel' }));
    await waitFor(() => {
      expect(screen.queryByText('1 entry uses it.')).not.toBeInTheDocument();
    });
    expect(screen.getByRole('dialog', { name: 'Edit Book' })).toBeVisible();
  });

  it('offers no Archive instead for an archived Book', async () => {
    const { user } = start(
      '/settings/books/b-old',
      entrySeed([used('e1', 'b-old'), used('e2', 'b-old')]),
    );
    await screen.findByRole('dialog', { name: 'Edit Book' });
    await user.click(screen.getByRole('button', { name: 'Delete' }));
    const refused = await screen.findByRole('dialog', { name: 'Can\'t delete "Old Venture"' });
    expect(within(refused).getByText('2 entries use it.')).toBeVisible();
    expect(within(refused).queryByRole('button', { name: 'Archive instead' })).toBeNull();
    expect(within(refused).getByRole('button', { name: 'Cancel' })).toBeVisible();
  });

  it('moves the Book switcher to All Books when the picked Book is deleted', async () => {
    const { user, router } = start('/settings/books/b-alpha');
    await screen.findByRole('dialog', { name: 'Edit Book' });
    act(() => {
      useBookScopeStore.getState().setScope({ kind: 'one', bookId: bk('b-alpha') });
    });
    expect(useBookScopeStore.getState().scope).toEqual({ kind: 'one', bookId: bk('b-alpha') });
    await user.click(screen.getByRole('button', { name: 'Delete' }));
    expect(await screen.findByText('Book deleted')).toBeVisible();
    await waitFor(() => {
      expect(useBookScopeStore.getState().scope).toEqual({ kind: 'all' });
    });
    await act(() => router.navigate('/accounts'));
    expect(await screen.findByRole('radio', { name: 'All Books' })).toBeChecked();
    expect(screen.queryByRole('radio', { name: 'Alpha Studio' })).not.toBeInTheDocument();
  });
});
