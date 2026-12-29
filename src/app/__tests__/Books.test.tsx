import { type StartupResult } from '@/db';
import { bookSeed, testBook } from '@/db/testing';
import type { BookId } from '@/domain';
import { UNDO_WINDOW_MS } from '@/shared/lib/undo-window';
import { act, fireEvent, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { controlledStart } from './helpers/controlled-start';
import { ONBOARDED, renderApp } from './helpers/render-app';

const bk = (text: string) => text as BookId;
const ALPHA = testBook({ id: bk('b-alpha'), name: 'Alpha Studio', sortOrder: 1 });
const BETA = testBook({ id: bk('b-beta'), name: 'Beta Shop', sortOrder: 2 });
const OLD = testBook({ id: bk('b-old'), name: 'Old Venture', sortOrder: 3, isArchived: true });
const ACCOUNTS_ON_ALPHA = {
  sql: "UPDATE accounts SET default_book_id = 'b-alpha'",
  params: [],
};
// The seed insert ignores the archived flag, so archive it the way a user would have.
const OLD_ARCHIVED = { sql: "UPDATE books SET is_archived = 1 WHERE id = 'b-old'", params: [] };
const FAIL_UPDATES = {
  sql: "CREATE TRIGGER t BEFORE UPDATE ON books BEGIN SELECT RAISE(ABORT, 'disk full'); END",
  params: [],
};

afterEach(() => {
  vi.useRealTimers();
});

function start(
  path: string,
  books = [ALPHA, BETA, OLD],
  extra = [ACCOUNTS_ON_ALPHA, OLD_ARCHIVED],
) {
  vi.useFakeTimers({ shouldAdvanceTime: true });
  vi.setSystemTime(new Date('2026-12-12T15:00:00Z'));
  const view = renderApp({ path, seed: [...ONBOARDED, ...bookSeed(books), ...extra] });
  return { ...view, user: userEvent.setup({ advanceTimers: vi.advanceTimersByTime }) };
}

const switcher = () => screen.queryByRole('radiogroup', { name: 'Book', hidden: true });

describe('Books page', () => {
  it('lists Home first as Built in with no link, then Books in order, then Archived', async () => {
    const { user } = start('/settings/books');
    expect(await screen.findByRole('heading', { name: 'Books' })).toBeVisible();
    expect(screen.getByText('Home and business Books')).toBeVisible();
    const main = within(screen.getByRole('main'));
    const items = main.getAllByRole('listitem').map((li) => li.textContent);
    expect(items.slice(0, 3)).toEqual(['HomeBuilt in', 'Alpha Studio', 'Beta Shop']);
    expect(main.queryByRole('link', { name: /Home/ })).not.toBeInTheDocument();
    expect(main.queryByText('Old Venture')).not.toBeInTheDocument();
    await user.click(main.getByRole('button', { name: 'Archived (1)' }));
    expect(main.getByRole('link', { name: 'Old Venture' })).toBeVisible();
  });

  it('shows the empty text with only Home and no switcher', async () => {
    start('/settings/books', [], []);
    expect(await screen.findByText(/No business Books yet\./)).toBeVisible();
    expect(switcher()).not.toBeInTheDocument();
  });

  it('shows no empty text when only archived Books exist', async () => {
    start('/settings/books', [OLD], [OLD_ARCHIVED]);
    expect(await screen.findByRole('button', { name: 'Archived (1)' })).toBeVisible();
    expect(screen.queryByText(/No business Books yet/)).not.toBeInTheDocument();
  });

  it('creating the first Business Book makes the switcher appear', async () => {
    const { user } = start('/settings/books', [], []);
    await user.click(await screen.findByRole('link', { name: 'New Book' }));
    expect(await screen.findByRole('dialog', { name: 'New Book' })).toBeVisible();
    await user.type(screen.getByLabelText('Name'), '  Side Gig ');
    await user.click(screen.getByRole('button', { name: /^Save$/ }));
    expect(await screen.findByText('Saved.')).toBeVisible();
    await waitFor(() => {
      expect(screen.queryByRole('dialog', { name: 'New Book' })).toBeNull();
    });
    expect(await screen.findByRole('radiogroup', { name: 'Book', hidden: true })).toBeVisible();
    expect(within(screen.getByRole('main')).getByRole('link', { name: 'Side Gig' })).toBeVisible();
  });

  it('asks for a name and refuses a name taken by Home, any Book or an archived one', async () => {
    const { user } = start('/settings/books/new');
    await screen.findByRole('dialog', { name: 'New Book' });
    const save = screen.getByRole('button', { name: /^Save$/ });
    await user.click(save);
    expect(await screen.findByText('Enter a name.')).toBeVisible();
    for (const taken of ['home', 'ALPHA STUDIO', 'old venture']) {
      await user.clear(screen.getByLabelText('Name'));
      await user.type(screen.getByLabelText('Name'), taken);
      await user.click(save);
      expect(await screen.findByText(`A Book called "${taken}" already exists.`)).toBeVisible();
    }
  });

  it.each([
    ['a new Book', '/settings/books/new', 'personal'],
    ['a rename', '/settings/books/b-beta', 'Personal'],
  ])('refuses "Personal" for %s and says why', async (_, path, typed) => {
    const { user } = start(path);
    await screen.findByRole('dialog');
    const name = screen.getByLabelText('Name');
    await user.clear(name);
    await user.type(name, ` ${typed} `);
    await user.click(screen.getByRole('button', { name: /^Save$/ }));
    const text = `"${typed}" means Home here. Choose another name.`;
    expect(await screen.findByText(text)).toBeVisible();
    expect(name).toBeInvalid();
    expect(name).toHaveAccessibleDescription(text);
    expect(screen.queryByText('Saved.')).not.toBeInTheDocument();
  });

  it('renames and recolours a Book, and may keep its own name', async () => {
    const { user } = start('/settings/books/b-alpha');
    await screen.findByRole('dialog', { name: 'Edit Book' });
    const name = screen.getByLabelText('Name');
    expect(name).toHaveValue('Alpha Studio');
    await user.clear(name);
    await user.type(name, 'Alpha Works');
    const colours = screen.getByRole('group', { name: 'Colour' });
    const first = within(colours).getAllByRole('button')[1];
    if (first === undefined) throw new Error('no swatch');
    await user.click(first);
    expect(first).toHaveAttribute('aria-pressed', 'true');
    await user.click(screen.getByRole('button', { name: /^Save$/ }));
    expect(await screen.findByText('Saved.')).toBeVisible();
    expect(await screen.findByRole('link', { name: 'Alpha Works' })).toBeVisible();
  });

  it('asks before discarding unsaved changes', async () => {
    const { user } = start('/settings/books/b-beta');
    await screen.findByRole('dialog', { name: 'Edit Book' });
    await user.type(screen.getByLabelText('Name'), ' 2');
    await user.click(screen.getByRole('button', { name: 'Cancel' }));
    expect(await screen.findByText('You have unsaved changes in this Book.')).toBeVisible();
  });

  it('does not open Home in the editor', async () => {
    start('/settings/books/home');
    expect(await screen.findByText('Could not open the Book.')).toBeVisible();
  });

  it('shows no failure text while a Book unarchive is retrying', async () => {
    const { user } = start(
      '/settings/books/b-old',
      [ALPHA, BETA, OLD],
      [OLD_ARCHIVED, FAIL_UPDATES],
    );
    await user.click(await screen.findByRole('button', { name: 'Unarchive' }));
    expect(await screen.findByText('1 change not saved. Retrying…')).toBeVisible();
    expect(screen.queryByText("Couldn't unarchive Old Venture. Nothing was changed.")).toBeNull();
  });
});

describe('Book archive', () => {
  it('archives, and Undo inside the window brings back the Account default Book', async () => {
    const { user, router } = start('/settings/books/b-alpha');
    await screen.findByRole('dialog', { name: 'Edit Book' });
    await user.click(screen.getByRole('button', { name: 'Archive' }));
    expect(await screen.findByText('Alpha Studio archived')).toBeVisible();
    await waitFor(() => {
      expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    });
    expect(await screen.findByRole('button', { name: 'Archived (2)' })).toBeVisible();
    await user.click(screen.getByRole('button', { name: 'Undo' }));
    expect(await screen.findByRole('button', { name: 'Archived (1)' })).toBeVisible();
    await act(() => router.navigate('/accounts'));
    expect(await screen.findAllByText('Alpha Studio')).not.toHaveLength(0);
  });

  it('clears the Account default Book, and keeps it archived once the Undo expires', async () => {
    const { user, router } = start('/settings/books/b-alpha');
    await screen.findByRole('dialog', { name: 'Edit Book' });
    await user.click(screen.getByRole('button', { name: 'Archive' }));
    expect(await screen.findByText('Alpha Studio archived')).toBeVisible();
    act(() => {
      vi.advanceTimersByTime(UNDO_WINDOW_MS + 1000);
    });
    await waitFor(() => {
      expect(screen.queryByText('Alpha Studio archived')).not.toBeInTheDocument();
    });
    expect(screen.getByRole('button', { name: 'Archived (2)' })).toBeVisible();
    await act(() => router.navigate('/accounts'));
    await screen.findByRole('heading', { name: /Accounts/ });
    expect(screen.queryByText('Alpha Studio')).not.toBeInTheDocument();
  });

  it('drops unsaved edits without the discard prompt', async () => {
    const { user } = start('/settings/books/b-beta');
    await screen.findByRole('dialog', { name: 'Edit Book' });
    await user.type(screen.getByLabelText('Name'), ' extra');
    await user.click(screen.getByRole('button', { name: 'Archive' }));
    expect(await screen.findByText('Beta Shop archived')).toBeVisible();
    expect(screen.queryByText(/unsaved changes/)).not.toBeInTheDocument();
  });

  it('hides the switcher with the last Business Book archived, unarchive brings it back', async () => {
    const { user } = start('/settings/books/b-alpha', [ALPHA], []);
    expect(await screen.findByRole('radiogroup', { name: 'Book', hidden: true })).toBeVisible();
    await user.click(await screen.findByRole('button', { name: 'Archive' }));
    expect(await screen.findByText('Alpha Studio archived')).toBeVisible();
    await waitFor(() => {
      expect(switcher()).not.toBeInTheDocument();
    });
    await user.click(await screen.findByRole('button', { name: 'Archived (1)' }));
    await user.click(screen.getByRole('link', { name: 'Alpha Studio' }));
    await user.click(await screen.findByRole('button', { name: 'Unarchive' }));
    expect(await screen.findByText('Alpha Studio unarchived')).toBeVisible();
    expect(await screen.findByRole('radiogroup', { name: 'Book', hidden: true })).toBeVisible();
  });

  it('blocks Save and Cancel while Archive runs, and still shows the Undo toast', async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    vi.setSystemTime(new Date('2026-12-12T15:00:00Z'));
    const seed = [...ONBOARDED, ...bookSeed([ALPHA, BETA, OLD]), ACCOUNTS_ON_ALPHA, OLD_ARCHIVED];
    const { start: controlled, holdWrites } = controlledStart(seed);
    renderApp({ path: '/settings/books/b-beta', start: controlled });
    const user = userEvent.setup({ advanceTimers: vi.advanceTimersByTime });
    await screen.findByRole('dialog', { name: 'Edit Book' });
    const release = holdWrites();
    // All three happen while the archive write is held in flight.
    await user.click(screen.getByRole('button', { name: 'Archive' }));
    await user.click(screen.getByRole('button', { name: /^Save$/ }));
    fireEvent.keyDown(screen.getByRole('dialog'), { key: 'Escape' });
    expect(screen.getByRole('dialog', { name: 'Edit Book' })).toBeInTheDocument();
    release();
    expect(await screen.findByText('Beta Shop archived')).toBeVisible();
    expect(screen.getByRole('button', { name: 'Undo' })).toBeVisible();
    expect(screen.queryByText('Saved.')).not.toBeInTheDocument();
  });

  it('shows no failure text while a Book archive is retrying', async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    vi.setSystemTime(new Date('2026-12-12T15:00:00Z'));
    const seed = [...ONBOARDED, ...bookSeed([ALPHA, BETA, OLD]), OLD_ARCHIVED, FAIL_UPDATES];
    renderApp({ path: '/settings/books/b-beta', start: controlledStart(seed).start });
    const user = userEvent.setup({ advanceTimers: vi.advanceTimersByTime });
    await screen.findByRole('dialog', { name: 'Edit Book' });
    await user.click(screen.getByRole('button', { name: 'Archive' }));
    expect(await screen.findByText('1 change not saved. Retrying…')).toBeVisible();
    expect(screen.queryByText("Couldn't archive Beta Shop. Nothing was changed.")).toBeNull();
  });
});

describe('Back while a Book is being archived', () => {
  it('still shows the Undo toast, and Undo brings the Book and its Account back', async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    vi.setSystemTime(new Date('2026-12-12T15:00:00Z'));
    const seed = [...ONBOARDED, ...bookSeed([ALPHA, BETA, OLD]), ACCOUNTS_ON_ALPHA, OLD_ARCHIVED];
    const controlled = controlledStart(seed);
    let started: Promise<StartupResult> | undefined;
    // One start for the app and the reads, so both see the same database.
    const start = () => (started ??= controlled.start());
    const stored = async () => {
      const result = await start();
      if (result.kind !== 'ready') throw new Error('database not ready');
      const { client } = result.database;
      return {
        book: await client.query("SELECT is_archived FROM books WHERE id = 'b-alpha'"),
        accounts: await client.query('SELECT default_book_id FROM accounts'),
      };
    };
    const notArchived = { book: [{ is_archived: 0 }], accounts: [{ default_book_id: 'b-alpha' }] };
    const { router } = renderApp({ from: '/settings', path: '/settings/books', start });
    const user = userEvent.setup({ advanceTimers: vi.advanceTimersByTime });
    await user.click(await screen.findByRole('link', { name: 'Alpha Studio' }));
    await screen.findByRole('dialog', { name: 'Edit Book' });

    const release = controlled.holdWrites();
    const held = controlled.control.holdWrites;
    let writeWaiting = false;
    // The same hold, which also records that a write reached it.
    controlled.control.holdWrites = {
      then: (resolve: (value: unknown) => void) => {
        writeWaiting = true;
        void held?.then(resolve);
      },
    } as Promise<unknown>;
    await user.click(screen.getByRole('button', { name: 'Archive' }));
    await waitFor(() => {
      expect(writeWaiting).toBe(true);
    });
    await act(() => router.navigate(-1));
    expect(screen.queryByText('Alpha Studio archived')).not.toBeInTheDocument();
    expect(await stored()).toEqual(notArchived);
    release();

    expect(await screen.findByText('Alpha Studio archived')).toBeVisible();
    const undo = screen.getByRole('button', { name: 'Undo' });
    expect(undo).toBeVisible();
    expect(await stored()).toEqual({
      book: [{ is_archived: 1 }],
      accounts: [{ default_book_id: null }],
    });
    await user.click(undo);
    await waitFor(async () => {
      expect(await stored()).toEqual(notArchived);
    });
  });
});

describe('Book save', () => {
  const SEED = [...ONBOARDED, ...bookSeed([ALPHA, BETA, OLD]), OLD_ARCHIVED];

  async function openBeta(seed: typeof SEED) {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    vi.setSystemTime(new Date('2026-12-12T15:00:00Z'));
    const controlled = controlledStart(seed);
    renderApp({ path: '/settings/books/b-beta', start: controlled.start });
    const user = userEvent.setup({ advanceTimers: vi.advanceTimersByTime });
    await screen.findByRole('dialog', { name: 'Edit Book' });
    await user.type(await screen.findByLabelText('Name'), ' 2');
    return { user, controlled };
  }

  it('shows no failure text while a Book save is retrying, and the banner counts it', async () => {
    const { user } = await openBeta([...SEED, FAIL_UPDATES]);
    await user.click(screen.getByRole('button', { name: /^Save$/ }));
    expect(await screen.findByText('1 change not saved. Retrying…')).toBeVisible();
    expect(screen.queryByText("Couldn't save Beta Shop 2. Nothing was changed.")).toBeNull();
  });

  it('shows the failure text when a Book save is refused', async () => {
    const { user, controlled } = await openBeta(SEED);
    controlled.stop();
    await user.click(screen.getByRole('button', { name: /^Save$/ }));
    expect(
      await screen.findByText("Couldn't save Beta Shop 2. Nothing was changed."),
    ).toBeVisible();
  });
});

describe('Books load error', () => {
  it('says the Books could not load and shows them after Retry', async () => {
    const user = userEvent.setup();
    const controlled = controlledStart([...ONBOARDED, ...bookSeed([ALPHA, BETA])]);
    controlled.control.failReads = /FROM books/;
    renderApp({ path: '/settings/books', start: controlled.start });

    expect(await screen.findByText('Could not load your Books.')).toBeVisible();
    expect(screen.getByRole('alert')).toBeVisible();
    expect(screen.queryByRole('link', { name: 'Alpha Studio' })).toBeNull();

    controlled.control.failReads = null;
    await act(async () => {
      await user.click(screen.getByRole('button', { name: 'Retry' }));
    });
    expect(await screen.findByRole('link', { name: 'Alpha Studio' })).toBeVisible();
    expect(screen.queryByText('Could not load your Books.')).toBeNull();
  });
});
