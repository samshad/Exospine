import {
  accountStatement,
  bookSeed,
  entrySeed,
  testAccount,
  testBook,
  testEntry,
} from '@/db/testing';
import type { StartupResult, Statement } from '@/db';
import type { AccountId, BookId, CategoryId, CurrencyCode } from '@/domain';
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

function account(
  id: string,
  name: string,
  currency = 'CAD',
  book: string | null = null,
): Statement {
  return accountStatement(
    testAccount({
      id: id as AccountId,
      name,
      currency: currency as CurrencyCode,
      defaultBookId: book as BookId | null,
    }),
  );
}

const BASE = [
  ...ONBOARDED,
  account('chq', 'Chequing'),
  account('usd', 'Dollars', 'USD'),
  ...bookSeed([testBook({ id: 'shop' as BookId, name: 'Shop' })]),
  account('till', 'Till', 'CAD', 'shop'),
];

type Row = Record<string, string | number | null>;

function open(path: string, entries = [testEntry({ title: 'Visa', accountId: 'chq' as never })]) {
  const opened: Extract<StartupResult, { kind: 'ready' }>['database'][] = [];
  const base = memoryStart([...BASE, ...entrySeed(entries)]);
  const start = async () => {
    const result = await base();
    if (result.kind === 'ready') opened.push(result.database);
    return result;
  };
  const rendered = renderApp({ path, start });
  const user = userEvent.setup({ advanceTimers: vi.advanceTimersByTime });
  const rows = () =>
    opened[0]?.client.query<Row>('SELECT * FROM entries ORDER BY direction DESC') ??
    Promise.resolve([]);
  return { ...rendered, user, rows };
}

async function convertForm(user: ReturnType<typeof userEvent.setup>) {
  const dialog = await screen.findByRole('dialog', { name: 'Edit entry' });
  await within(dialog).findByLabelText('Amount');
  await user.click(within(dialog).getByRole('tab', { name: 'Transfer' }));
  // The Transfer form is a new dialog, so look it up again.
  const converting = await screen.findByRole('dialog', { name: 'Edit entry' });
  await within(converting).findByRole('combobox', { name: 'From' });
  return converting;
}

async function pick(user: ReturnType<typeof userEvent.setup>, name: string, option: string) {
  await user.click(screen.getByRole('combobox', { name }));
  await user.click(await screen.findByRole('option', { name: option }));
}

describe('Convert a Standard Entry to a Transfer', () => {
  it('offers Transfer on an open Standard Entry only', async () => {
    const { user } = open('/entries/entry-1');
    const dialog = await screen.findByRole('dialog', { name: 'Edit entry' });
    await within(dialog).findByLabelText('Amount');
    expect(within(dialog).getByRole('tab', { name: 'Transfer' })).toBeVisible();
    await user.click(within(dialog).getByRole('button', { name: 'Cancel' }));
  });

  it('fixes the Entry’s Account as From for an outflow and lists same-currency targets', async () => {
    const { user } = open('/entries/entry-1');
    const dialog = await convertForm(user);
    expect(within(dialog).getByRole('combobox', { name: 'From' })).toHaveTextContent('Chequing');
    expect(within(dialog).getByLabelText('Amount')).toHaveValue('12.00');
    expect(within(dialog).getByLabelText('Title (optional)')).toHaveValue('Visa');
    await user.click(within(dialog).getByRole('combobox', { name: 'To' }));
    expect(screen.getAllByRole('option').map((o) => o.textContent)).toEqual([
      'Cash · CAD',
      'Till · CAD',
    ]);
  });

  it('keeps the id, clears the Category and adds the other half in one save', async () => {
    const { user, rows, router } = open('/entries/entry-1');
    const dialog = await convertForm(user);
    await pick(user, 'To', 'Till · CAD');
    await user.click(within(dialog).getByRole('button', { name: 'Save' }));
    await waitFor(() => {
      expect(router.state.location.pathname).toBe('/entries');
    });
    expect(await screen.findByText('Saved.')).toBeInTheDocument();
    const [out, into] = await rows();
    expect(out).toMatchObject({
      id: 'entry-1',
      account_id: 'chq',
      kind: 'transfer',
      direction: 'outflow',
      category_id: null,
      amount: 1200,
      title: 'Visa',
    });
    expect(into).toMatchObject({ account_id: 'till', kind: 'transfer', direction: 'inflow' });
    expect(into?.amount).toBe(1200);
    expect(out?.transfer_group).toBe(into?.transfer_group);
    expect(out?.transfer_group).not.toBeNull();
    // Both halves take the new-entry Book of their own Account, the kept one too.
    expect([out?.book_id, into?.book_id]).toEqual(['home', 'shop']);
  });

  it('keeps an inflow as the To half and picks From', async () => {
    const entries = [
      testEntry({
        id: 'pay' as never,
        title: 'Back',
        direction: 'inflow',
        categoryId: null as unknown as CategoryId,
        accountId: 'chq' as never,
      }),
    ];
    const { user, rows } = open('/entries/pay', entries);
    const dialog = await convertForm(user);
    expect(within(dialog).getByRole('combobox', { name: 'To' })).toHaveTextContent('Chequing');
    await pick(user, 'From', 'Till · CAD');
    await user.click(within(dialog).getByRole('button', { name: 'Save' }));
    await waitFor(async () => {
      const [out, into] = await rows();
      expect(into).toMatchObject({ id: 'pay', account_id: 'chq', kind: 'transfer' });
      expect(out).toMatchObject({ account_id: 'till', direction: 'outflow' });
    });
  });

  it('lets each half’s Book be changed before saving', async () => {
    const { user, rows } = open('/entries/entry-1');
    const dialog = await convertForm(user);
    await pick(user, 'To', 'Cash · CAD');
    await pick(user, 'From Book', 'Shop');
    await user.click(within(dialog).getByRole('button', { name: 'Save' }));
    await waitFor(async () => {
      const [out, into] = await rows();
      expect([out?.book_id, into?.book_id]).toEqual(['shop', 'home']);
    });
  });

  it('asks for the other Account when Save is pressed without one', async () => {
    const { user, rows } = open('/entries/entry-1');
    const dialog = await convertForm(user);
    await user.click(within(dialog).getByRole('button', { name: 'Save' }));
    expect(await within(dialog).findByText('Choose an account to move the money to')).toBeVisible();
    expect(await rows()).toHaveLength(1);
  });

  it('goes back to the Expense form with the shared fields', async () => {
    const { user } = open('/entries/entry-1');
    const dialog = await convertForm(user);
    await user.type(within(dialog).getByLabelText('Title (optional)'), ' bill');
    await user.click(within(dialog).getByRole('tab', { name: 'Expense' }));
    const standard = await screen.findByRole('dialog', { name: 'Edit entry' });
    await waitFor(() => {
      expect(within(standard).getByLabelText('Title (optional)')).toHaveValue('Visa bill');
    });
    expect(within(standard).getByRole('button', { name: 'Groceries' })).toHaveAttribute(
      'aria-pressed',
      'true',
    );
  });

  it('keeps unsaved Entry form edits on the way back, and Income drops the Category', async () => {
    const { user } = open('/entries/entry-1');
    let dialog = await screen.findByRole('dialog', { name: 'Edit entry' });
    await within(dialog).findByLabelText('Amount');
    await pick(user, 'Account', 'Cash · CAD');
    dialog = await convertForm(user);
    await user.click(within(dialog).getByRole('tab', { name: 'Income' }));
    const standard = await screen.findByRole('dialog', { name: 'Edit entry' });
    await waitFor(() => {
      expect(within(standard).getByRole('tab', { name: 'Income' })).toHaveAttribute(
        'aria-selected',
        'true',
      );
    });
    expect(within(standard).getByRole('combobox', { name: 'Account' })).toHaveTextContent('Cash');
    expect(within(standard).queryByRole('button', { name: 'Groceries', pressed: true })).toBeNull();
  });

  it('uses the Account on screen, saved or not, as the kept half', async () => {
    const { user, rows } = open('/entries/entry-1');
    let dialog = await screen.findByRole('dialog', { name: 'Edit entry' });
    await within(dialog).findByLabelText('Amount');
    await pick(user, 'Account', 'Cash · CAD');
    dialog = await convertForm(user);
    expect(within(dialog).getByRole('combobox', { name: 'From' })).toHaveTextContent('Cash');
    await pick(user, 'To', 'Till · CAD');
    await user.click(within(dialog).getByRole('button', { name: 'Save' }));
    await waitFor(async () => {
      const [out, into] = await rows();
      expect(out).toMatchObject({ id: 'entry-1', account_id: 'default', direction: 'outflow' });
      expect(into).toMatchObject({ account_id: 'till', direction: 'inflow' });
    });
  });
});
