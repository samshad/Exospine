import { accountStatement, entrySeed, testAccount, testEntry, testTransfer } from '@/db/testing';
import type { AccountId, CategoryId, CurrencyCode, Entry, EntryId, MinorUnits } from '@/domain';
import { screen, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { ACCOUNT_GONE } from './helpers/deleted-account';
import { KEPT_LINE, openKeptApp } from './helpers/kept-app';
import { closed, editor, fillEntry } from './helpers/schedule-app';

beforeEach(() => {
  vi.useFakeTimers({ shouldAdvanceTime: true });
  vi.setSystemTime(new Date('2026-12-12T15:00:00Z'));
});
afterEach(() => {
  vi.useRealTimers();
});

const [chq, sav] = ['chq' as AccountId, 'sav' as AccountId];
const NOT_SAVED = /^Not saved:/;

async function openApp(...more: Parameters<typeof openKeptApp>[1][]) {
  const app = await openKeptApp('/entries', [
    accountStatement(testAccount({ id: chq, name: 'Chequing' })),
    accountStatement(testAccount({ id: sav, name: 'Savings' })),
    ...more.flat(),
  ]);
  await screen.findByRole('navigation', { name: 'Workspaces' });
  return app;
}
type App = Awaited<ReturnType<typeof openApp>>;

const goneAccount = (app: App) =>
  app.meanwhile([
    { sql: "DELETE FROM accounts WHERE id = 'chq'" },
    {
      sql: `INSERT OR IGNORE INTO delete_markers (id, table_name, row_id, deleted_at, created_at, updated_at)
        VALUES ('gone-chq', 'accounts', 'chq', 1, 1, 1)`,
    },
  ]);

/** These new Entries wait, each a change of its own; then Chequing goes and storage works again. */
async function refuseLater(app: App, ...entries: Partial<Entry>[]) {
  app.refuse();
  for (const [index, entry] of entries.entries()) {
    const id = `e${String(index)}` as EntryId;
    const row = testEntry({ accountId: chq, title: 'Market', ...entry, id });
    await app.write(id, ...entrySeed([row]));
  }
  await goneAccount(app);
  await app.mend();
}

describe('Changes refused later, side by side', () => {
  it('stores the change that waited behind a refused one, and names only the refused one', async () => {
    const app = await openApp();
    await refuseLater(app, { title: 'Market' }, { title: 'Bakery', accountId: sav });
    expect(await screen.findAllByText(NOT_SAVED)).toHaveLength(1);
    expect(screen.getByText(NOT_SAVED)).toHaveTextContent('Not saved: Market, ');
    expect(screen.queryByText(KEPT_LINE)).toBeNull();
    expect(await app.query('SELECT title FROM entries')).toEqual([{ title: 'Bakery' }]);
  });

  it('shows two that read alike as two, each closed on its own', async () => {
    const app = await openApp();
    await refuseLater(app, {}, {});
    expect(await screen.findAllByText(NOT_SAVED)).toHaveLength(2);
    const last = screen.getAllByRole('button', { name: 'Dismiss' })[1];
    if (last === undefined) throw new Error('no Dismiss');
    await app.user.click(last);
    expect(screen.getAllByText(NOT_SAVED)).toHaveLength(1);
    expect(screen.getByRole('group', { name: 'Changes not saved' })).toHaveFocus();
  });

  it('shows one message, the newer one, for a change refused twice', async () => {
    const app = await openApp();
    await refuseLater(app, { amount: 1250 as MinorUnits });
    expect(await screen.findByText(NOT_SAVED)).toHaveTextContent('$12.50');
    await refuseLater(app, { amount: 1300 as MinorUnits });
    expect(screen.getAllByText(NOT_SAVED)).toHaveLength(1);
    expect(screen.getByText(NOT_SAVED)).toHaveTextContent('$13.00');
  });

  it('takes away only the message of the change that is saved, and keeps the focus near', async () => {
    const app = await openApp();
    await refuseLater(app, { title: 'Market' }, { title: 'Bakery' });
    expect(await screen.findAllByText(NOT_SAVED)).toHaveLength(2);
    screen.getAllByRole('button', { name: 'Dismiss' })[0]?.focus();
    const again = testEntry({ id: 'e0' as EntryId, accountId: sav, title: 'Market' });
    await app.write('e0', ...entrySeed([again]));
    expect(screen.getAllByText(NOT_SAVED)).toHaveLength(1);
    expect(screen.getByText(NOT_SAVED)).toHaveTextContent('Not saved: Bakery, ');
    expect(screen.getByRole('group', { name: 'Changes not saved' })).toHaveFocus();
  });

  it('leaves the focus where the person is when a message goes by itself', async () => {
    const app = await openApp();
    await refuseLater(app, {});
    await screen.findByText(NOT_SAVED);
    const link = within(screen.getByRole('navigation', { name: 'Workspaces' })).getAllByRole(
      'link',
    )[0];
    link?.focus();
    await app.write('e0', ...entrySeed([testEntry({ id: 'e0' as EntryId, accountId: sav })]));
    expect(screen.queryByText(NOT_SAVED)).toBeNull();
    expect(link).toHaveFocus();
  });
});

describe('The words of a change refused later', () => {
  it('say that the sides of a Transfer would not match', async () => {
    const app = await openApp(entrySeed(testTransfer('t', chq, sav, { title: 'Float' })));
    app.refuse();
    await app.write('half', { sql: "UPDATE entries SET amount = 999 WHERE id = 't-out'" });
    await app.mend();
    expect(await screen.findByText(NOT_SAVED)).toHaveTextContent(
      /Not saved: Float, .* The two sides of the transfer would no longer match\. Please check it and try again\.$/,
    );
  });

  it('use the Category name, a currency without decimals and the own number marks', async () => {
    const setting = (key: string, value: string) => ({
      sql: 'INSERT OR REPLACE INTO synced_settings (key, value, updated_at) VALUES (?, ?, 1)',
      params: [key, value],
    });
    const app = await openApp([
      setting('customNumberFormat', 'true'),
      setting('thousandsSeparator', '.'),
      setting('decimalSeparator', ','),
    ]);
    const [category] = await app.query("SELECT id FROM categories WHERE name = 'Groceries'");
    await refuseLater(app, {
      title: '',
      categoryId: category?.id as CategoryId,
      amount: 1234567 as MinorUnits,
      currency: 'JPY' as CurrencyCode,
    });
    const message = await screen.findByText(NOT_SAVED);
    expect(message).toHaveTextContent('Not saved: Groceries, ');
    expect(message).toHaveTextContent('1.234.567');
    expect(message).toHaveTextContent('JPY');
  });
});

it('Clear This Device takes the messages with it', async () => {
  const app = await openApp();
  await refuseLater(app, {});
  await screen.findByText(NOT_SAVED);
  await app.go('/settings');
  await app.user.click(await screen.findByRole('button', { name: 'Clear This Device' }));
  await app.user.type(await screen.findByLabelText('Type CLEAR to confirm'), 'CLEAR');
  await app.user.click(screen.getByRole('button', { name: 'Clear This Device' }));
  await app.user.click(await screen.findByRole('button', { name: 'Get Started' }));
  await app.user.click(await screen.findByRole('radio', { name: /USD/ }));
  await app.user.click(screen.getByRole('button', { name: 'Confirm' }));
  const area = await screen.findByRole('group', { name: 'Changes not saved' });
  await app.settle();
  expect(area).toBeEmptyDOMElement();
});

describe('A Save refused with the editor still in use', () => {
  async function fill(app: App, title: string) {
    await app.go('/entries/new');
    const dialog = await editor('New entry');
    await fillEntry(app.user, dialog, '12.50');
    await app.user.type(within(dialog).getByLabelText('Title (optional)'), title);
    await app.user.click(screen.getByRole('combobox', { name: 'Account' }));
    await app.user.click(await screen.findByRole('option', { name: /Chequing/ }));
    return dialog;
  }

  it('"Save & add another" keeps the values and shows the reason', async () => {
    const app = await openApp();
    const dialog = await fill(app, 'Market');
    await goneAccount(app);
    await app.user.click(within(dialog).getByRole('button', { name: 'Save & add another' }));
    expect(await within(dialog).findByText(ACCOUNT_GONE)).toHaveAttribute('role', 'alert');
    expect(within(dialog).getByLabelText('Title (optional)')).toHaveValue('Market');
    expect(screen.queryByText('Entry saved')).toBeNull();
  });

  it('that waited first, then is saved on another Account from the same form, is stored once', async () => {
    const app = await openApp();
    const dialog = await fill(app, 'Market');
    app.refuse();
    await app.user.click(within(dialog).getByRole('button', { name: 'Save' }));
    await app.settle();
    await goneAccount(app);
    await app.mend();
    expect(screen.getAllByText(NOT_SAVED)).toHaveLength(1);
    await app.user.click(screen.getByRole('combobox', { name: 'Account' }));
    await app.user.click(await screen.findByRole('option', { name: /Savings/ }));
    await app.user.click(within(dialog).getByRole('button', { name: 'Save' }));
    await closed('New entry');
    expect(await app.query('SELECT title FROM entries')).toEqual([{ title: 'Market' }]);
    expect(screen.queryByText(NOT_SAVED)).toBeNull();
  });
});
