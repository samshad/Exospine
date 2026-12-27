import {
  accountStatement,
  bookSeed,
  entrySeed,
  testAccount,
  testBook,
  testTransferHalf,
} from '@/db/testing';
import type { StartupResult, Statement } from '@/db';
import { type AccountId, type BookId, type EntryId } from '@/domain';
import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { useBookScopeStore } from '../state/book-scope-store';
import { memoryStart, ONBOARDED, renderApp } from './helpers/render-app';

beforeEach(() => {
  vi.useFakeTimers({ shouldAdvanceTime: true, toFake: ['Date'] });
  vi.setSystemTime(new Date('2026-12-12T15:00:00Z'));
});
afterEach(() => {
  vi.useRealTimers();
  useBookScopeStore.setState({ scope: { kind: 'all' } });
});

function account(id: string, name: string, closed = false, book: string | null = null): Statement {
  return accountStatement(
    testAccount({
      id: id as AccountId,
      name,
      isClosed: closed,
      defaultBookId: book as BookId | null,
    }),
  );
}

const half = (id: string, accountId: string, direction: 'outflow' | 'inflow', over = {}) =>
  testTransferHalf({
    id: id as EntryId,
    accountId: accountId as AccountId,
    direction,
    amount: 1250 as never,
    title: 'Float',
    transferGroup: 'grp',
    ...over,
  });
const pair = (over = {}) => [
  half('out', 'chq', 'outflow', over),
  half('in', 'default', 'inflow', over),
];

const BASE = [
  ...ONBOARDED,
  account('chq', 'Chequing'),
  account('wal', 'Wallet'),
  account('old', 'Old', true),
];

type Row = Record<string, string | number | null>;

function open(path: string, entries = pair(), seed: readonly Statement[] = BASE) {
  const opened: Extract<StartupResult, { kind: 'ready' }>['database'][] = [];
  const base = memoryStart([...seed, ...entrySeed(entries)]);
  const start = async () => {
    const result = await base();
    if (result.kind === 'ready') opened.push(result.database);
    return result;
  };
  const rendered = renderApp({ path, start });
  const user = userEvent.setup({ advanceTimers: vi.advanceTimersByTime });
  const rows = () =>
    opened[0]?.client.query<Row>(
      "SELECT * FROM entries WHERE kind = 'transfer' ORDER BY direction DESC",
    ) ?? Promise.resolve([]);
  return { ...rendered, user, rows };
}

async function pick(user: ReturnType<typeof userEvent.setup>, name: string, option: string) {
  await user.click(screen.getByRole('combobox', { name }));
  await user.click(await screen.findByRole('option', { name: option }));
}

describe('Edit a Transfer', () => {
  it.each(['out', 'in'])('opens the Transfer form from the %s half', async (id) => {
    open(`/entries/${id}`);
    const dialog = await screen.findByRole('dialog', { name: 'Edit entry' });
    expect(await within(dialog).findByRole('combobox', { name: 'From' })).toHaveTextContent(
      'Chequing',
    );
    expect(within(dialog).getByRole('combobox', { name: 'To' })).toHaveTextContent('Cash');
    expect(within(dialog).getByLabelText('Amount')).toHaveValue('12.50');
    expect(within(dialog).getByLabelText('Title (optional)')).toHaveValue('Float');
    expect(within(dialog).getByText('Transfer')).toBeVisible();
    expect(within(dialog).queryByRole('tab')).toBeNull();
    expect(within(dialog).queryByRole('button', { name: 'Save & add another' })).toBeNull();
    expect(within(dialog).queryByText('Book')).toBeNull();
  });

  it('saves both halves in place and keeps ids, group and created time', async () => {
    const { user, rows, router } = open('/entries/in');
    const dialog = await screen.findByRole('dialog', { name: 'Edit entry' });
    const amount = await within(dialog).findByLabelText('Amount');
    await user.clear(amount);
    await user.type(amount, '20');
    await user.clear(within(dialog).getByLabelText('Title (optional)'));
    await user.type(within(dialog).getByLabelText('Title (optional)'), 'Bigger');
    await pick(user, 'To', 'Wallet · CAD');
    await user.click(within(dialog).getByRole('button', { name: 'Save' }));
    await waitFor(() => {
      expect(router.state.location.pathname).toBe('/entries');
    });
    expect(await screen.findByText('Saved.')).toBeInTheDocument();
    const [out, into] = await rows();
    expect(out).toMatchObject({ id: 'out', account_id: 'chq', amount: 2000, title: 'Bigger' });
    expect(into).toMatchObject({ id: 'in', account_id: 'wal', amount: 2000, title: 'Bigger' });
    expect(out?.transfer_group).toBe('grp');
    expect(into?.transfer_group).toBe('grp');
    expect(out?.created_at).toBe(into?.created_at);
    expect(out?.updated_at).toBe(into?.updated_at);
  });

  it('limits From and To to open Accounts in the same currency', async () => {
    const { user } = open('/entries/out');
    const dialog = await screen.findByRole('dialog', { name: 'Edit entry' });
    await within(dialog).findByLabelText('Amount');
    await user.click(screen.getByRole('combobox', { name: 'From' }));
    expect(screen.getAllByRole('option').map((o) => o.textContent)).toEqual(
      ['Cash · CAD', 'Chequing · CAD', 'Wallet · CAD'].filter((name) => name !== 'Cash · CAD'),
    );
  });

  it('shows a From and To Book that follow a moved half’s Account until picked', async () => {
    const seed = [
      ...BASE,
      ...bookSeed([testBook({ id: 'shop' as BookId, name: 'Shop' })]),
      account('biz', 'Till', false, 'shop'),
    ];
    const { user, rows } = open('/entries/out', pair(), seed);
    const dialog = await screen.findByRole('dialog', { name: 'Edit entry' });
    expect(await within(dialog).findByRole('combobox', { name: 'From Book' })).toHaveTextContent(
      'Home',
    );
    expect(within(dialog).getByRole('combobox', { name: 'To Book' })).toHaveTextContent('Home');
    await pick(user, 'To', 'Till · CAD');
    expect(within(dialog).getByRole('combobox', { name: 'To Book' })).toHaveTextContent('Shop');
    await pick(user, 'From Book', 'Shop');
    await user.click(within(dialog).getByRole('button', { name: 'Save' }));
    await waitFor(async () => {
      const [out, into] = await rows();
      expect([out?.book_id, into?.book_id, into?.account_id]).toEqual(['shop', 'shop', 'biz']);
    });
  });

  it('lets each half’s Book be changed by hand', async () => {
    const seed = [...BASE, ...bookSeed([testBook({ id: 'shop' as BookId, name: 'Shop' })])];
    const { user, rows } = open('/entries/out', pair(), seed);
    const dialog = await screen.findByRole('dialog', { name: 'Edit entry' });
    await within(dialog).findByRole('combobox', { name: 'To Book' });
    await pick(user, 'To Book', 'Shop');
    await user.click(within(dialog).getByRole('button', { name: 'Save' }));
    await waitFor(async () => {
      const [out, into] = await rows();
      expect([out?.book_id, into?.book_id]).toEqual(['home', 'shop']);
    });
  });

  it('asks before discarding an edit', async () => {
    const { user } = open('/entries/out');
    const dialog = await screen.findByRole('dialog', { name: 'Edit entry' });
    await user.type(await within(dialog).findByLabelText('Title (optional)'), 'x');
    await user.click(within(dialog).getByRole('button', { name: 'Cancel' }));
    expect(await screen.findByRole('dialog', { name: 'Discard changes?' })).toBeVisible();
  });
});

describe('Transfer locks', () => {
  const CLOSED =
    'One side of this transfer is on a Closed Account. Closed accounts are read-only history, so this transfer is locked.';

  it('locks the whole Transfer when one half is on a Closed Account', async () => {
    const entries = [half('out', 'old', 'outflow'), half('in', 'default', 'inflow')];
    open('/entries/in', entries);
    const dialog = await screen.findByRole('dialog', { name: 'Edit entry' });
    expect(await within(dialog).findByText(CLOSED)).toBeVisible();
    expect(within(dialog).getByRole('combobox', { name: 'From' })).toHaveTextContent('Old');
    expect(within(dialog).getByLabelText('Amount')).toBeDisabled();
    expect(within(dialog).queryByRole('button', { name: 'Save' })).toBeNull();
    expect(within(dialog).queryByRole('button', { name: 'Duplicate' })).toBeNull();
    expect(within(dialog).getAllByRole('button', { name: 'Close' }).length).toBeGreaterThan(0);
  });

  it('locks a Transfer whose other half is missing', async () => {
    const { user } = open('/entries/out', [half('out', 'chq', 'outflow')]);
    const dialog = await screen.findByRole('dialog', { name: 'Edit entry' });
    expect(
      await within(dialog).findByText(
        "The other side of this transfer is missing, so it can't be edited. Delete it from the list.",
      ),
    ).toBeVisible();
    expect(within(dialog).getByLabelText('Amount')).toBeDisabled();
    expect(within(dialog).queryByRole('button', { name: 'Save' })).toBeNull();
    const [footerClose] = within(dialog).getAllByRole('button', { name: 'Close' });
    if (footerClose === undefined) throw new Error('no Close button');
    await user.click(footerClose);
    await waitFor(() => {
      expect(screen.queryByRole('dialog', { name: 'Edit entry' })).toBeNull();
    });
  });
});
