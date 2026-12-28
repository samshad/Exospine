import {
  accountStatement,
  bookSeed,
  entrySeed,
  testAccount,
  testBook,
  testEntry,
} from '@/db/testing';
import { type AccountId, type BookId, type CurrencyCode, HOME_BOOK_ID } from '@/domain';
import type { Statement, StartupResult } from '@/db';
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

function account(id: string, name: string, currency = 'CAD', closed = false): Statement {
  return accountStatement(
    testAccount({
      id: id as AccountId,
      name,
      currency: currency as CurrencyCode,
      isClosed: closed,
    }),
  );
}

const SEED = [
  ...ONBOARDED,
  account('chq', 'Chequing'),
  account('euro', 'Euro wallet', 'EUR'),
  account('old', 'Old', 'CAD', true),
];

type Row = Record<string, string | number | null>;

async function open(path: string, seed: readonly Statement[] = SEED) {
  const opened: Extract<StartupResult, { kind: 'ready' }>['database'][] = [];
  const base = memoryStart(seed);
  const start = async () => {
    const result = await base();
    if (result.kind === 'ready') opened.push(result.database);
    return result;
  };
  const rendered = renderApp({ path, start });
  const user = userEvent.setup({ advanceTimers: vi.advanceTimersByTime });
  const dialog = await screen.findByRole('dialog', { name: 'New entry' });
  const rows = () =>
    opened[0]?.client.query<Row>(
      "SELECT * FROM entries WHERE kind = 'transfer' ORDER BY direction DESC",
    ) ?? Promise.resolve([]);
  return { ...rendered, user, dialog, rows };
}

async function pick(user: ReturnType<typeof userEvent.setup>, name: string, option: string) {
  await user.click(screen.getByRole('combobox', { name }));
  await user.click(await screen.findByRole('option', { name: option }));
}

describe('Transfer form', () => {
  it('opens with From preset from the address and lists only same-currency open Accounts for To', async () => {
    const { user, dialog } = await open('/entries/new?mode=transfer&from=chq');
    await within(dialog).findByLabelText('Amount');
    expect(screen.getByRole('combobox', { name: 'From' })).toHaveTextContent('Chequing');
    expect(within(dialog).queryByText('Category')).toBeNull();
    expect(within(dialog).queryByText('This is a refund')).toBeNull();
    expect(within(dialog).queryByText('Book')).toBeNull();
    expect(within(dialog).queryByText('Equivalent (optional)')).toBeNull();
    expect(within(dialog).getByText('Only CAD accounts are shown.')).toBeVisible();
    await user.click(screen.getByRole('combobox', { name: 'To' }));
    expect(screen.getAllByRole('option').map((o) => o.textContent)).toEqual(['Cash · CAD']);
  });

  it('says when there is no other open Account to move money to', async () => {
    const { dialog } = await open('/entries/new?mode=transfer&from=euro');
    await within(dialog).findByLabelText('Amount');
    expect(within(dialog).getByText('No other open EUR Account to move money to.')).toBeVisible();
  });

  it('asks for To and an amount above zero', async () => {
    const { user, dialog, rows } = await open('/entries/new?mode=transfer&from=chq');
    await within(dialog).findByLabelText('Amount');
    await user.click(within(dialog).getByRole('button', { name: 'Save' }));
    expect(await within(dialog).findByText('Choose an account to move the money to')).toBeVisible();
    expect(within(dialog).getByText('Enter an amount above zero')).toBeVisible();
    expect(await rows()).toEqual([]);
  });

  it('asks for a From Account when none is picked', async () => {
    const closeAll = {
      sql: "UPDATE accounts SET is_closed = 1 WHERE name IN ('Cash', 'Chequing', 'Euro wallet')",
      params: [],
    };
    const { user, dialog, rows } = await open('/entries/new?mode=transfer', [...SEED, closeAll]);
    await within(dialog).findByLabelText('Amount');
    await user.click(within(dialog).getByRole('button', { name: 'Save' }));
    // The From field's own value, then its error, before the To field.
    await waitFor(() => {
      expect(dialog).toHaveTextContent('FromChoose an accountChoose an accountTo');
    });
    expect(await rows()).toEqual([]);
  });

  it('saves two halves sharing group, date, time, title and note', async () => {
    const { user, dialog, rows, router } = await open('/entries/new?mode=transfer&from=chq');
    await user.type(await within(dialog).findByLabelText('Amount'), '25.50');
    await pick(user, 'To', 'Cash · CAD');
    await user.click(within(dialog).getByRole('button', { name: 'Edit time' }));
    await user.type(within(dialog).getByLabelText('Title (optional)'), 'Float');
    await user.type(within(dialog).getByLabelText('Note (optional)'), 'For the till');
    await user.click(within(dialog).getByRole('button', { name: 'Save' }));
    await waitFor(() => {
      expect(router.state.location.pathname).toBe('/entries');
    });
    expect(await screen.findByText('Saved.')).toBeInTheDocument();
    const [out, into] = await rows();
    expect(out).toMatchObject({
      account_id: 'chq',
      direction: 'outflow',
      amount: 2550,
      currency: 'CAD',
      title: 'Float',
      note: 'For the till',
      kind: 'transfer',
      category_id: null,
    });
    expect(into).toMatchObject({ account_id: 'default', direction: 'inflow', amount: 2550 });
    for (const key of ['transfer_group', 'occurred_on', 'time_of_day', 'created_at']) {
      expect(out?.[key]).toBe(into?.[key]);
    }
    expect(out?.transfer_group).toEqual(expect.any(String));
    expect(out?.occurred_on).toBe('2026-12-12');
    expect(out?.time_of_day).not.toBeNull();
  });

  it('names the From Book when neither half is in the viewed Book scope', async () => {
    useBookScopeStore.setState({ scope: { kind: 'one', bookId: HOME_BOOK_ID } });
    const seed = [
      ...SEED,
      ...bookSeed([testBook({ id: 'shop' as BookId, name: 'Shop' })]),
      { sql: "UPDATE accounts SET default_book_id = 'shop'", params: [] },
    ];
    const { user, dialog } = await open('/entries/new?mode=transfer&from=chq', seed);
    await user.type(await within(dialog).findByLabelText('Amount'), '5');
    await pick(user, 'To', 'Cash · CAD');
    await user.click(within(dialog).getByRole('button', { name: 'Save' }));
    expect(await screen.findByText('Saved in Shop')).toBeInTheDocument();
  });

  it('Save & add another keeps From, To and the date and clears the rest', async () => {
    const { user, dialog, rows } = await open('/entries/new?mode=transfer&from=chq');
    await user.type(await within(dialog).findByLabelText('Amount'), '5');
    await pick(user, 'To', 'Cash · CAD');
    await user.type(within(dialog).getByLabelText('Title (optional)'), 'One');
    await user.click(within(dialog).getByRole('button', { name: 'Save & add another' }));
    expect(await screen.findByText('Entry saved')).toBeInTheDocument();
    expect(within(dialog).getByLabelText('Amount')).toHaveValue('');
    expect(within(dialog).getByLabelText('Title (optional)')).toHaveValue('');
    expect(screen.getByRole('combobox', { name: 'From' })).toHaveTextContent('Chequing');
    expect(screen.getByRole('combobox', { name: 'To' })).toHaveTextContent('Cash');
    expect(await rows()).toHaveLength(2);
  });

  it('is reached from the mode control and carries the typed fields over, both ways', async () => {
    const { user, dialog } = await open('/entries/new', [...SEED, ...entrySeed([testEntry()])]);
    await user.type(await within(dialog).findByLabelText('Amount'), '9');
    await user.type(within(dialog).getByLabelText('Title (optional)'), 'Move');
    await user.click(within(dialog).getByRole('tab', { name: 'Transfer' }));
    // The Transfer form is a fresh dialog.
    const transfer = await screen.findByRole('dialog', { name: 'New entry' });
    expect(await within(transfer).findByRole('combobox', { name: 'From' })).toHaveTextContent(
      'Cash',
    );
    expect(within(transfer).getByLabelText('Amount')).toHaveValue('9');
    expect(within(transfer).getByLabelText('Title (optional)')).toHaveValue('Move');
    await user.click(within(transfer).getByRole('tab', { name: 'Income' }));
    const back = await screen.findByRole('dialog', { name: 'New entry' });
    expect(await within(back).findByLabelText('Amount')).toHaveValue('9');
    expect(within(back).getByLabelText('Title (optional)')).toHaveValue('Move');
    expect(within(back).getByRole('tab', { name: 'Income' })).toHaveAttribute(
      'aria-selected',
      'true',
    );
  });

  it('asks before discarding a typed Transfer', async () => {
    const { user, dialog } = await open('/entries/new?mode=transfer&from=chq');
    await user.type(await within(dialog).findByLabelText('Amount'), '5');
    await user.click(within(dialog).getByRole('button', { name: 'Cancel' }));
    expect(await screen.findByRole('dialog', { name: 'Discard changes?' })).toBeVisible();
  });
});
