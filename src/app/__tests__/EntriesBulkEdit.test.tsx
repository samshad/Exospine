import {
  accountStatement,
  entrySeed,
  testAccount,
  testEntry,
  testTransferHalf,
} from '@/db/testing';
import type { StartupResult, Statement } from '@/db';
import type { AccountId, BookId, CivilDate, CurrencyCode, EntryId } from '@/domain';
import { UNDO_WINDOW_MS } from '@/shared/lib/undo-window';
import { act, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { memoryStart, ONBOARDED, renderApp } from './helpers/render-app';

beforeEach(() => {
  vi.useFakeTimers({ shouldAdvanceTime: true });
  vi.setSystemTime(new Date('2026-12-12T15:00:00Z'));
  window.sessionStorage.clear();
});
afterEach(() => {
  vi.useRealTimers();
});

const day = (value: string) => value as CivilDate;
const id = (value: string) => value as EntryId;
const account = (accountId: string, name: string, currency: string, closed: boolean): Statement =>
  accountStatement(
    testAccount({
      id: accountId as AccountId,
      name,
      currency: currency as CurrencyCode,
      isClosed: closed,
    }),
  );
const BUSINESS: Statement = {
  sql: `INSERT INTO books (id, name, kind, created_at, updated_at)
    VALUES ('biz', 'Acme', 'business', 0, 0)`,
};
/** An archived Book with one entry in it. */
const ARCHIVED_SHOP: readonly Statement[] = [
  {
    sql: `INSERT INTO books (id, name, kind, is_archived, created_at, updated_at)
      VALUES ('shop', 'Shop', 'business', 1, 0, 0)`,
  },
  ...entrySeed([
    testEntry({
      id: 's' as EntryId,
      title: 'Shop lunch',
      bookId: 'shop' as BookId,
      occurredOn: '2026-12-08' as CivilDate,
    }),
  ]),
];
/** Makes every later write of `event` on entries fail, as a full disk would. */
const refuse = (event: 'INSERT' | 'UPDATE') =>
  `CREATE TRIGGER refuse BEFORE ${event} ON entries BEGIN SELECT RAISE(ABORT, 'disk full'); END`;
const half = (idValue: string, direction: 'outflow' | 'inflow') =>
  testTransferHalf({
    id: id(idValue),
    transferGroup: 'g1',
    direction,
    // The "Savings" of the ledger; a test without it leaves this half on an Account that is not stored.
    accountId: (direction === 'outflow' ? 'default' : 'sav') as AccountId,
    occurredOn: day('2026-12-09'),
  });

interface Options {
  savings?: boolean;
  business?: boolean;
  archivedShop?: boolean;
  everything?: boolean;
}

function ledger({ savings = true, business = false, archivedShop = false }: Options): Statement[] {
  return [
    ...ONBOARDED,
    account('old', 'Old card', 'CAD', true),
    account('oldusd', 'Old dollars', 'USD', true),
    account('usd', 'Dollars', 'USD', false),
    ...(savings ? [account('sav', 'Savings', 'CAD', false)] : []),
    ...(business ? [BUSINESS] : []),
    ...(archivedShop ? ARCHIVED_SHOP : []),
    ...entrySeed([
      testEntry({ id: id('a'), title: 'Costco run', occurredOn: day('2026-12-12') }),
      testEntry({
        id: id('u'),
        title: 'Dollar lunch',
        accountId: 'usd' as AccountId,
        currency: 'USD' as CurrencyCode,
        occurredOn: day('2026-12-11'),
      }),
      testEntry({
        id: id('b'),
        title: 'Acme lunch',
        bookId: 'biz' as BookId,
        occurredOn: day('2026-12-10'),
      }),
      testEntry({
        id: id('d'),
        title: 'Old dinner',
        accountId: 'old' as AccountId,
        occurredOn: day('2026-12-01'),
      }),
      testEntry({
        id: id('e'),
        title: 'Old breakfast',
        accountId: 'old' as AccountId,
        occurredOn: day('2026-11-30'),
      }),
      testEntry({
        id: id('f'),
        title: 'Old dollar meal',
        accountId: 'oldusd' as AccountId,
        currency: 'USD' as CurrencyCode,
        occurredOn: day('2026-11-29'),
      }),
      half('out', 'outflow'),
      half('in', 'inflow'),
    ]),
  ];
}

function open(options: Options = {}) {
  const opened: Extract<StartupResult, { kind: 'ready' }>['database'][] = [];
  const base = memoryStart(ledger(options));
  renderApp({
    path: '/entries',
    start: async () => {
      const result = await base();
      if (result.kind === 'ready') opened.push(result.database);
      return result;
    },
  });
  const user = userEvent.setup({ advanceTimers: vi.advanceTimersByTime });
  const column = async (column: 'account_id' | 'book_id', entry: string) =>
    (
      await opened[0]?.client.query<Record<string, string>>(
        `SELECT ${column} AS v FROM entries WHERE id = ?`,
        [entry],
      )
    )?.[0]?.v;
  const count = async (title: string) =>
    (
      await opened[0]?.client.query<{ n: number }>(
        'SELECT COUNT(*) AS n FROM entries WHERE title = ?',
        [title],
      )
    )?.[0]?.n;
  const tick = async (title: string) => {
    await user.click(await screen.findByRole('checkbox', { name: `Select ${title}` }));
  };
  const bar = (name: string) => screen.findByRole('button', { name });
  return { user, column, count, tick, bar, opened };
}

describe('Bulk Account from the Selection bar', () => {
  it('moves the eligible rows, skips closed ones with a line, clears the selection and undoes', async () => {
    const { user, column, tick, bar } = open();
    await tick('Costco run');
    await tick('Old dinner');
    await tick('Old breakfast');
    await user.click(await bar('Account'));
    const dialog = await screen.findByRole('dialog');
    expect(within(dialog).getByText('Move to account · 1 of 3')).toBeVisible();
    expect(within(dialog).getByRole('button', { name: 'Cancel' })).toBeVisible();
    expect(within(dialog).getByRole('button', { name: 'Move' })).toBeDisabled();
    await user.click(within(dialog).getByRole('combobox', { name: 'Account' }));
    expect(screen.getAllByRole('option').map((o) => o.textContent)).toEqual(['Savings · CAD']);
    await user.click(screen.getByRole('option', { name: 'Savings · CAD' }));
    await user.click(within(dialog).getByRole('button', { name: 'Move' }));
    expect(
      await screen.findByText('1 moved to Savings. 2 entries on a closed account skipped.'),
    ).toBeVisible();
    expect(await column('account_id', 'a')).toBe('sav');
    expect(await column('account_id', 'd')).toBe('old');
    await waitFor(() => {
      expect(screen.queryByText(/ selected/)).toBeNull();
    });
    await user.click(screen.getByRole('button', { name: 'Undo' }));
    await waitFor(async () => {
      expect(await column('account_id', 'a')).toBe('default');
    });
  });

  it('drops Undo after 5 seconds and keeps the move', async () => {
    const { user, column, tick, bar } = open();
    await tick('Costco run');
    await user.click(await bar('Account'));
    const dialog = await screen.findByRole('dialog');
    await user.click(within(dialog).getByRole('combobox', { name: 'Account' }));
    await user.click(screen.getByRole('option', { name: 'Savings · CAD' }));
    await user.click(within(dialog).getByRole('button', { name: 'Move' }));
    await screen.findByText('1 moved to Savings.');
    act(() => {
      vi.advanceTimersByTime(UNDO_WINDOW_MS + 1000);
    });
    await waitFor(() => {
      expect(screen.queryByRole('button', { name: 'Undo' })).toBeNull();
    });
    expect(await column('account_id', 'a')).toBe('sav');
  });

  it('shows the Undo failure text when a row changed since', async () => {
    const { user, tick, bar, opened } = open();
    await tick('Costco run');
    await user.click(await bar('Account'));
    const dialog = await screen.findByRole('dialog');
    await user.click(within(dialog).getByRole('combobox', { name: 'Account' }));
    await user.click(screen.getByRole('option', { name: 'Savings · CAD' }));
    await user.click(within(dialog).getByRole('button', { name: 'Move' }));
    await screen.findByText('1 moved to Savings.');
    await opened[0]?.client.query(
      "UPDATE entries SET updated_at = updated_at + 99999 WHERE id = 'a'",
    );
    await user.click(screen.getByRole('button', { name: 'Undo' }));
    expect(await screen.findByText("Couldn't undo. Some entries changed since.")).toBeVisible();
  });

  it('shows no failure text while the move is retrying, and keeps the selection', async () => {
    const { user, tick, bar, opened } = open();
    await tick('Costco run');
    await opened[0]?.client.query(refuse('UPDATE'));
    await user.click(await bar('Account'));
    const dialog = await screen.findByRole('dialog');
    await user.click(within(dialog).getByRole('combobox', { name: 'Account' }));
    await user.click(screen.getByRole('option', { name: 'Savings · CAD' }));
    await user.click(within(dialog).getByRole('button', { name: 'Move' }));
    expect(await screen.findByText('1 change not saved. Retrying…')).toBeVisible();
    expect(screen.queryByText('Could not move the selected entries.')).toBeNull();
    expect(screen.getByText(/^1 selected/)).toBeVisible();
  });

  it('is disabled across currencies, with its hint', async () => {
    const { tick, bar } = open();
    await tick('Costco run');
    await tick('Dollar lunch');
    const button = await bar('Account');
    expect(button).toBeDisabled();
    expect(button).toHaveAccessibleDescription('Select entries in one currency to move.');
    expect(screen.getByText('Select entries in one currency to move.')).toBeVisible();
  });

  it('is disabled when no other open Account holds the currency', async () => {
    const { tick, bar } = open({ savings: false });
    await tick('Costco run');
    const button = await bar('Account');
    expect(button).toBeDisabled();
    expect(button).toHaveAccessibleDescription('No other open CAD account to move to.');
    expect(screen.getByText('No other open CAD account to move to.')).toBeVisible();
  });

  it('says "Nothing changed." with the skip line when nothing is eligible', async () => {
    const { user, tick, bar } = open();
    await tick('Old dinner');
    await user.click(await bar('Account'));
    expect(
      await screen.findByText('Nothing changed. 1 entry on a closed account skipped.'),
    ).toBeVisible();
    expect(screen.queryByRole('dialog')).toBeNull();
    // A bulk action that changes nothing keeps the selection (D20).
    expect(screen.getByText(/^1 selected/)).toBeVisible();
  });
});

describe('Bulk Account and the Book', () => {
  it('moves the Books that follow, says so, and Undo puts both columns back', async () => {
    const { user, column, tick, bar, opened } = open({ business: true });
    await tick('Costco run');
    await tick('Acme lunch');
    await opened[0]?.client.query("UPDATE accounts SET default_book_id = 'biz' WHERE id = 'sav'");
    await user.click(await bar('Account'));
    const dialog = await screen.findByRole('dialog');
    await user.click(within(dialog).getByRole('combobox', { name: 'Account' }));
    await user.click(screen.getByRole('option', { name: 'Savings · CAD' }));
    await user.click(within(dialog).getByRole('button', { name: 'Move' }));
    // A toast is in the page a moment before it is shown.
    await waitFor(() => {
      expect(screen.getByText('2 moved to Savings. 1 is now in Acme.')).toBeVisible();
    });
    expect(await column('account_id', 'b')).toBe('sav');
    expect(await column('book_id', 'a')).toBe('biz');
    expect(await column('book_id', 'b')).toBe('biz');
    await user.click(screen.getByRole('button', { name: 'Undo' }));
    await waitFor(async () => {
      expect(await column('account_id', 'a')).toBe('default');
    });
    expect(await column('book_id', 'a')).toBe('home');
    expect(await column('account_id', 'b')).toBe('default');
    expect(await column('book_id', 'b')).toBe('biz');
  });
});

describe('Bulk Book from the Selection bar', () => {
  it('counts a Transfer once in "N of M" and lists every skip, plural and singular', async () => {
    const { user, tick, bar } = open({ business: true });
    await tick('Old dinner');
    await user.click(screen.getByRole('button', { name: 'Select all' }));
    await waitFor(() => {
      expect(screen.getByText(/^7 selected/)).toBeInTheDocument();
    });
    await user.click(await bar('Book'));
    const dialog = await screen.findByRole('dialog');
    expect(within(dialog).getByText('Move to Book · 3 of 7')).toBeVisible();
    await user.click(within(dialog).getByRole('combobox', { name: 'Book' }));
    await user.click(screen.getByRole('option', { name: 'Home' }));
    await user.click(within(dialog).getByRole('button', { name: 'Move' }));
    expect(
      await screen.findByText(
        '1 moved to Home. 3 entries on a closed account skipped. 1 transfer skipped.',
      ),
    ).toBeVisible();
  });

  it('is hidden without a Business Book', async () => {
    const { tick } = open();
    await tick('Costco run');
    await screen.findByRole('toolbar', { name: 'Selection' });
    expect(screen.queryByRole('button', { name: 'Book' })).toBeNull();
  });

  it("starts on the first eligible row's Book, moves, skips and undoes", async () => {
    const { user, column, tick, bar } = open({ business: true });
    await tick('Acme lunch');
    await tick('Costco run');
    await tick('Old dinner');
    await user.click(await bar('Book'));
    const dialog = await screen.findByRole('dialog');
    expect(within(dialog).getByText('Move to Book · 2 of 3')).toBeVisible();
    const picker = within(dialog).getByRole('combobox', { name: 'Book' });
    expect(picker).toHaveTextContent('Acme');
    await user.click(picker);
    await user.click(screen.getByRole('option', { name: 'Home' }));
    await user.click(within(dialog).getByRole('button', { name: 'Move' }));
    expect(
      await screen.findByText('1 moved to Home. 1 entry on a closed account skipped.'),
    ).toBeVisible();
    expect(await column('book_id', 'b')).toBe('home');
    await user.click(screen.getByRole('button', { name: 'Undo' }));
    await waitFor(async () => {
      expect(await column('book_id', 'b')).toBe('biz');
    });
  });

  it('starts with no Book when the first row is in an archived one, and Undo puts it back', async () => {
    const { user, column, tick, bar } = open({ business: true, archivedShop: true });
    await tick('Shop lunch');
    await tick('Costco run');
    await user.click(await bar('Book'));
    const dialog = await screen.findByRole('dialog');
    const reason = 'This Book is archived. Choose another.';
    const picker = within(dialog).getByRole('combobox', { name: 'Book' });
    const move = within(dialog).getByRole('button', { name: 'Move' });
    expect(picker).toHaveTextContent('Choose a book');
    expect(picker).toHaveAccessibleDescription(reason);
    expect(within(dialog).getByText(reason)).toBeVisible();
    expect(move).toBeDisabled();
    await user.click(picker);
    expect(screen.getAllByRole('option').map((option) => option.textContent)).toEqual([
      'Home',
      'Acme',
    ]);
    await user.click(screen.getByRole('option', { name: 'Acme' }));
    expect(within(dialog).queryByText(reason)).toBeNull();
    await user.click(move);
    expect(await screen.findByText('2 moved to Acme.')).toBeVisible();
    expect(await column('book_id', 's')).toBe('biz');
    await user.click(screen.getByRole('button', { name: 'Undo' }));
    await waitFor(async () => {
      expect(await column('book_id', 's')).toBe('shop');
    });
    expect(await column('book_id', 'a')).toBe('home');
  });

  it('counts only rows that moved, and keeps the selection when none did (D20)', async () => {
    const { user, tick, bar } = open({ business: true });
    await tick('Costco run');
    await user.click(await bar('Book'));
    const dialog = await screen.findByRole('dialog');
    await user.click(within(dialog).getByRole('combobox', { name: 'Book' }));
    await user.click(screen.getByRole('option', { name: 'Home' }));
    await user.click(within(dialog).getByRole('button', { name: 'Move' }));
    expect(await screen.findByText('Nothing changed.')).toBeVisible();
    expect(screen.queryByRole('button', { name: 'Undo' })).toBeNull();
    expect(screen.queryByRole('dialog')).toBeNull();
    expect(screen.getByText(/^1 selected/)).toBeVisible();
  });

  it('shows no failure text while the Book move is retrying, and keeps the selection', async () => {
    const { user, tick, bar, opened } = open({ business: true });
    await tick('Acme lunch');
    await opened[0]?.client.query(refuse('UPDATE'));
    await user.click(await bar('Book'));
    const dialog = await screen.findByRole('dialog');
    await user.click(within(dialog).getByRole('combobox', { name: 'Book' }));
    await user.click(screen.getByRole('option', { name: 'Home' }));
    await user.click(within(dialog).getByRole('button', { name: 'Move' }));
    expect(await screen.findByText('1 change not saved. Retrying…')).toBeVisible();
    expect(screen.queryByText('Could not move the selected entries.')).toBeNull();
    expect(screen.getByText(/^1 selected/)).toBeVisible();
  });

  it('drops Undo after 5 seconds', async () => {
    const { user, column, tick, bar } = open({ business: true });
    await tick('Costco run');
    await user.click(await bar('Book'));
    const dialog = await screen.findByRole('dialog');
    await user.click(within(dialog).getByRole('combobox', { name: 'Book' }));
    await user.click(screen.getByRole('option', { name: 'Acme' }));
    await user.click(within(dialog).getByRole('button', { name: 'Move' }));
    await screen.findByText('1 moved to Acme.');
    act(() => {
      vi.advanceTimersByTime(UNDO_WINDOW_MS + 1000);
    });
    await waitFor(() => {
      expect(screen.queryByRole('button', { name: 'Undo' })).toBeNull();
    });
    expect(await column('book_id', 'a')).toBe('biz');
  });
});

describe('Bulk Copy to account from the Selection bar', () => {
  it('shows only with a Closed Account Standard Entry selected', async () => {
    const { tick, bar } = open();
    await tick('Costco run');
    await screen.findByRole('toolbar', { name: 'Selection' });
    expect(screen.queryByRole('button', { name: 'Copy to account…' })).toBeNull();
    await tick('Old dinner');
    expect(await bar('Copy to account…')).toBeEnabled();
  });

  it('copies the closed rows with the Default Account preselected, skips the rest and undoes', async () => {
    const { user, count, tick, bar } = open();
    await tick('Old dinner');
    await tick('Costco run');
    await user.click(await bar('Copy to account…'));
    const dialog = await screen.findByRole('dialog', { name: 'Copy to account' });
    expect(within(dialog).getByText('Only CAD accounts are shown.')).toBeVisible();
    expect(within(dialog).getByRole('combobox', { name: 'Account' })).toHaveTextContent('Cash');
    await user.click(within(dialog).getByRole('button', { name: 'Copy' }));
    expect(
      await screen.findByText(
        'Copied 1 to Cash. The originals stay in the closed account. 1 entry not on a closed account skipped.',
      ),
    ).toBeVisible();
    expect(await count('Old dinner')).toBe(2);
    await waitFor(() => {
      expect(screen.queryByText(/ selected/)).toBeNull();
    });
    await user.click(screen.getByRole('button', { name: 'Undo' }));
    await waitFor(async () => {
      expect(await count('Old dinner')).toBe(1);
    });
  });

  it('drops Undo after 5 seconds and keeps the copies', async () => {
    const { user, count, tick, bar } = open();
    await tick('Old dinner');
    await user.click(await bar('Copy to account…'));
    await user.click(await screen.findByRole('button', { name: 'Copy' }));
    await screen.findByText(/^Copied 1 to Cash\./);
    act(() => {
      vi.advanceTimersByTime(UNDO_WINDOW_MS + 1000);
    });
    await waitFor(() => {
      expect(screen.queryByRole('button', { name: 'Undo' })).toBeNull();
    });
    expect(await count('Old dinner')).toBe(2);
  });

  it('shows the Undo failure text when a copy changed since', async () => {
    const { user, tick, bar, opened } = open();
    await tick('Old dinner');
    await user.click(await bar('Copy to account…'));
    await user.click(await screen.findByRole('button', { name: 'Copy' }));
    await screen.findByText(/^Copied 1 to Cash\./);
    await opened[0]?.client.query(
      "UPDATE entries SET updated_at = updated_at + 99999 WHERE title = 'Old dinner' AND id <> 'd'",
    );
    await user.click(screen.getByRole('button', { name: 'Undo' }));
    expect(await screen.findByText("Couldn't undo. Some entries changed since.")).toBeVisible();
  });

  it('shows no failure text while the copy is retrying, and keeps the selection', async () => {
    const { user, tick, bar, opened } = open();
    await tick('Old dinner');
    await opened[0]?.client.query(refuse('INSERT'));
    await user.click(await bar('Copy to account…'));
    await user.click(await screen.findByRole('button', { name: 'Copy' }));
    const dialog = within(screen.getByRole('dialog', { name: 'Copy to account' }));
    expect(await dialog.findByText('1 change not saved. Retrying…')).toBeVisible();
    expect(screen.queryByText('Could not copy the selected entries.')).toBeNull();
    expect(screen.getByText(/^1 selected/)).toBeVisible();
  });

  it('is disabled across currencies, with its hint', async () => {
    const { tick, bar } = open();
    await tick('Old dinner');
    await tick('Old dollar meal');
    const button = await bar('Copy to account…');
    expect(button).toBeDisabled();
    expect(button).toHaveAccessibleDescription('Select entries in one currency to copy.');
    expect(screen.getByText('Select entries in one currency to copy.')).toBeVisible();
  });
});
