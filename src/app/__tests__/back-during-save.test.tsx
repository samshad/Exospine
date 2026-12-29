/** Back while an archive or an unchanged save is in flight stays on the page it went to (#850). */
import { type StartupResult, type Statement } from '@/db';
import { RefusedWriteError } from '@/db/client/refused-write-error';
import { bookSeed, categorySeed, entrySeed, testBook, testCategory, testEntry } from '@/db/testing';
import type { BookId, CategoryId, CivilDate, EntryId } from '@/domain';
import { act, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { controlledStart } from './helpers/controlled-start';
import { holdWrite } from './helpers/held-write';
import { ONBOARDED, renderApp } from './helpers/render-app';

const bk = (text: string) => text as BookId;
const SEED: readonly Statement[] = [
  ...ONBOARDED,
  ...bookSeed([
    testBook({ id: bk('b-alpha'), name: 'Alpha Studio', sortOrder: 1 }),
    testBook({ id: bk('b-beta'), name: 'Beta Shop', sortOrder: 2 }),
    testBook({ id: bk('b-old'), name: 'Old Venture', sortOrder: 3 }),
  ]),
  { sql: "UPDATE accounts SET default_book_id = 'b-alpha'", params: [] },
  { sql: "UPDATE books SET is_archived = 1 WHERE id = 'b-old'", params: [] },
  ...categorySeed([testCategory({ id: 'x-pets' as CategoryId, name: 'Zed Pets' })]),
  ...entrySeed([
    testEntry({
      id: 'lunch' as EntryId,
      title: 'Zed lunch',
      occurredOn: '2026-12-10' as CivilDate,
    }),
  ]),
];

afterEach(() => {
  vi.useRealTimers();
});

/** The app at `path`, with `from` behind it, over storage whose writes can be held. */
function open(path: string, from?: string) {
  vi.useFakeTimers({ shouldAdvanceTime: true });
  vi.setSystemTime(new Date('2026-12-12T15:00:00Z'));
  const controlled = controlledStart(SEED);
  let started: Promise<StartupResult> | undefined;
  const start = () => (started ??= controlled.start());
  const { router } = renderApp({ path, start, ...(from === undefined ? {} : { from }) });
  const user = userEvent.setup({ advanceTimers: vi.advanceTimersByTime });
  const query = async (sql: string) => {
    const result = await start();
    if (result.kind !== 'ready') throw new Error('database not ready');
    return result.database.client.query(sql);
  };
  const at = () => router.state.location.pathname;
  const back = () => act(() => router.navigate(-1));
  /** Presses `name` and returns once its write waits at the hold. */
  const pressHeld = async (role: 'button' | 'menuitem', name: string | RegExp) => {
    const target = await screen.findByRole(role, { name });
    const hold = holdWrite(controlled);
    await user.click(target);
    await waitFor(() => {
      expect(hold.reached()).toBe(true);
    });
    return hold;
  };
  return { user, router, controlled, query, at, back, pressHeld };
}

/** Time for a late step in history to land, after the proof that the write did. */
const settle = () => act(() => new Promise<void>((done) => setTimeout(done, 300)));

const alphaArchived = "SELECT is_archived FROM books WHERE id = 'b-alpha'";
const defaults = 'SELECT DISTINCT default_book_id FROM accounts';

async function openBook(name: string) {
  const app = open('/settings/books', '/settings');
  if (name === 'Old Venture') {
    await app.user.click(await screen.findByRole('button', { name: 'Archived (1)' }));
  }
  await app.user.click(await screen.findByRole('link', { name }));
  await screen.findByRole('dialog', { name: 'Edit Book' });
  return app;
}

describe('Back while a Book write is in flight', () => {
  it('stays on Books after an archive lands, with a toast whose Undo restores it', async () => {
    const app = await openBook('Alpha Studio');
    const hold = await app.pressHeld('button', 'Archive');
    await app.back();
    expect(app.at()).toBe('/settings/books');
    hold.release();
    expect(await screen.findByText('Alpha Studio archived')).toBeVisible();
    await settle();
    expect(app.at()).toBe('/settings/books');

    expect(await app.query(alphaArchived)).toEqual([{ is_archived: 1 }]);
    expect(await app.query(defaults)).toEqual([{ default_book_id: null }]);
    await app.user.click(screen.getByRole('button', { name: 'Undo' }));
    await waitFor(async () => {
      expect(await app.query(alphaArchived)).toEqual([{ is_archived: 0 }]);
      expect(await app.query(defaults)).toEqual([{ default_book_id: 'b-alpha' }]);
    });
    expect(app.at()).toBe('/settings/books');
  });

  it('stays on Books after an unarchive lands, and says so', async () => {
    const app = await openBook('Old Venture');
    const hold = await app.pressHeld('button', 'Unarchive');
    await app.back();
    expect(app.at()).toBe('/settings/books');
    hold.release();
    expect(await screen.findByText('Old Venture unarchived')).toBeVisible();
    await settle();
    expect(app.at()).toBe('/settings/books');
  });

  it('stays on Books when the archive is refused, and shows the failure', async () => {
    const app = await openBook('Alpha Studio');
    const hold = await app.pressHeld('button', 'Archive');
    await app.back();
    expect(app.at()).toBe('/settings/books');
    hold.refuse(
      new RefusedWriteError({
        code: 'account-gone',
        item: { type: 'loan', name: 'Alpha Studio' },
        others: 0,
      }),
    );
    expect(
      await screen.findByText("Couldn't archive Alpha Studio. Nothing was changed."),
    ).toBeVisible();
    await settle();
    expect(app.at()).toBe('/settings/books');
    expect(await app.query(alphaArchived)).toEqual([{ is_archived: 0 }]);
  });

  it('keeps another Book editor open that was opened before the write landed', async () => {
    const app = await openBook('Alpha Studio');
    const hold = await app.pressHeld('button', 'Archive');
    await app.back();
    await app.user.click(await screen.findByRole('link', { name: 'Beta Shop' }));
    const second = await screen.findByRole('dialog', { name: 'Edit Book' });
    expect(await within(second).findByLabelText('Name')).toHaveValue('Beta Shop');
    hold.release();
    expect(await screen.findByText('Alpha Studio archived')).toBeVisible();
    await settle();
    expect(app.at()).toBe('/settings/books/b-beta');
    const still = screen.getByRole('dialog', { name: 'Edit Book' });
    expect(within(still).getByLabelText('Name')).toHaveValue('Beta Shop');
  });

  it('stays on the earlier page when the Book editor was opened by URL over it', async () => {
    const app = open('/accounts');
    await screen.findByRole('navigation', { name: 'Workspaces' });
    await act(() => app.router.navigate('/settings/books/b-alpha'));
    await screen.findByRole('dialog', { name: 'Edit Book' });
    const hold = await app.pressHeld('button', 'Archive');
    await app.back();
    expect(app.at()).toBe('/accounts');
    hold.release();
    expect(await screen.findByText('Alpha Studio archived')).toBeVisible();
    await settle();
    expect(app.at()).toBe('/accounts');
  });
});

describe('Back while another editor is writing', () => {
  it('stays on Categories after a Category archive lands', async () => {
    const app = open('/settings/categories', '/settings');
    await app.user.click(await screen.findByRole('link', { name: /Zed Pets/ }));
    await screen.findByRole('dialog', { name: 'Edit category' });
    await app.user.click(await screen.findByRole('button', { name: 'Actions' }));
    const hold = await app.pressHeld('menuitem', 'Archive');
    await app.back();
    expect(app.at()).toBe('/settings/categories');
    hold.release();
    expect(await screen.findByText('Zed Pets archived')).toBeVisible();
    await settle();
    expect(app.at()).toBe('/settings/categories');
  });

  it('stays on Entries after the save of an unchanged Entry lands', async () => {
    const app = open('/entries', '/settings');
    await app.user.click(await screen.findByText('Zed lunch'));
    const dialog = await screen.findByRole('dialog');
    await within(dialog).findByLabelText('Amount');
    const hold = await app.pressHeld('button', 'Save');
    await app.back();
    expect(app.at()).toBe('/entries');
    hold.release();
    expect(await screen.findByText('Saved.')).toBeVisible();
    await settle();
    expect(app.at()).toBe('/entries');
  });
});

describe('a Book archive with no Back press', () => {
  it('lands on Books when the editor was opened by URL', async () => {
    const app = open('/settings/books/b-alpha');
    await app.user.click(await screen.findByRole('button', { name: 'Archive' }));
    expect(await screen.findByText('Alpha Studio archived')).toBeVisible();
    await waitFor(() => {
      expect(screen.queryByRole('dialog')).toBeNull();
    });
    await settle();
    expect(app.at()).toBe('/settings/books');
  });

  it('takes exactly one step back when the editor was opened from Books', async () => {
    const app = await openBook('Alpha Studio');
    await app.user.click(screen.getByRole('button', { name: 'Archive' }));
    expect(await screen.findByText('Alpha Studio archived')).toBeVisible();
    await waitFor(() => {
      expect(screen.queryByRole('dialog')).toBeNull();
    });
    await settle();
    expect(app.at()).toBe('/settings/books');
    await app.back();
    expect(app.at()).toBe('/settings');
  });
});
