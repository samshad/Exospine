import { accountStatement, testAccount } from '@/db/testing';
import type { AccountId } from '@/domain';
import { act, screen, within } from '@testing-library/react';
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

type App = Awaited<ReturnType<typeof openKeptApp>>;

async function openApp() {
  const app = await openKeptApp('/entries', [
    accountStatement(testAccount({ id: 'chq' as AccountId, name: 'Chequing' })),
  ]);
  await screen.findByRole('navigation', { name: 'Workspaces' });
  return app;
}

const messageOf = (title: string, amount: string) =>
  `Not saved: ${title}, $${amount} CAD, Dec 12. ${ACCOUNT_GONE} Please check it and try again.`;

const area = () => screen.findByRole('group', { name: 'Changes not saved' });

/** Fills a new Entry on Chequing and presses Save, after `beforeSave`. */
async function saveOnChequing(
  { go, user }: App,
  title: string,
  amount: string,
  beforeSave?: () => Promise<unknown>,
) {
  await go('/entries/new');
  const dialog = await editor('New entry');
  await fillEntry(user, dialog, amount);
  await user.type(within(dialog).getByLabelText('Title (optional)'), title);
  await user.click(screen.getByRole('combobox', { name: 'Account' }));
  await user.click(await screen.findByRole('option', { name: /Chequing/ }));
  await beforeSave?.();
  await user.click(within(dialog).getByRole('button', { name: 'Save' }));
  return dialog;
}

/** Another Device deletes Chequing, past the Save Tracker: what waits here is not tried yet. */
const deleteChequing = ({ meanwhile }: App) =>
  meanwhile([
    { sql: "DELETE FROM accounts WHERE id = 'chq'" },
    {
      sql: `INSERT INTO delete_markers (id, table_name, row_id, deleted_at, created_at, updated_at)
        VALUES ('gone-chq', 'accounts', 'chq', 1, 1, 1)`,
    },
  ]);

/** Entries that waited while storage failed, and whose Account is gone once it works again. */
async function waitingEntries(app: App, ...entries: readonly (readonly [string, string])[]) {
  app.refuse();
  for (const [title, amount] of entries) {
    await saveOnChequing(app, title, amount);
    await app.settle();
    // The editor stays open while its save waits; leaving it asks nothing and the save goes on.
    await app.go('/entries');
    await closed('New entry');
  }
  await deleteChequing(app);
}

describe('A change that waited and is refused later', () => {
  it('is told once, with title, amount and date, and stays until it is closed by keyboard', async () => {
    const app = await openApp();
    await waitingEntries(app, ['Market', '12.50']);
    expect(await screen.findByText(KEPT_LINE)).toBeVisible();
    expect(await area()).toBeEmptyDOMElement();

    await app.mend();
    const message = messageOf('Market', '12.50');
    expect(await screen.findAllByText(message)).toHaveLength(1);
    expect(screen.queryByText(KEPT_LINE)).toBeNull();
    expect(await app.query('SELECT id FROM entries')).toEqual([]);

    await act(() => vi.advanceTimersByTimeAsync(20_000));
    await app.go('/settings');
    expect(screen.getAllByText(message)).toHaveLength(1);

    const dismiss = screen.getByRole('button', { name: 'Dismiss' });
    expect(dismiss).toHaveAccessibleDescription(message);
    dismiss.focus();
    await app.user.keyboard('{Enter}');
    expect(screen.queryByText(message)).toBeNull();
    expect(await area()).toHaveFocus();
  });

  it('shows both of two, and closing one leaves the other with the focus', async () => {
    const app = await openApp();
    await waitingEntries(app, ['Market', '12.50'], ['Bakery', '8.00']);
    await app.mend();

    const first = await screen.findByText(messageOf('Market', '12.50'));
    const second = screen.getByText(messageOf('Bakery', '8.00'));
    const [dismissFirst, dismissSecond] = screen.getAllByRole('button', { name: 'Dismiss' });
    if (dismissFirst === undefined) throw new Error('no Dismiss');
    await app.user.click(dismissFirst);
    expect(first).not.toBeInTheDocument();
    expect(second).toBeVisible();
    expect(dismissSecond).toHaveFocus();
  });

  it('during the onboarding review, shows once the person is back', async () => {
    const app = await openApp();
    await waitingEntries(app, ['Market', '12.50']);
    await app.go('/onboarding');
    await app.mend();
    const message = messageOf('Market', '12.50');
    expect(screen.queryByText(message)).toBeNull();

    await app.go('/entries');
    expect(await screen.findAllByText(message)).toHaveLength(1);
  });

  it('scrolls in its own area past three', async () => {
    const app = await openApp();
    await waitingEntries(app, ['A', '1.00'], ['B', '2.00'], ['C', '3.00'], ['D', '4.00']);
    await app.mend();
    await screen.findByText(messageOf('D', '4.00'));
    expect(await area()).toHaveClass('overflow-y-auto');

    const [dismiss] = screen.getAllByRole('button', { name: 'Dismiss' });
    if (dismiss === undefined) throw new Error('no Dismiss');
    await app.user.click(dismiss);
    expect(await area()).not.toHaveClass('overflow-y-auto');
  });
});

describe('The lasting message stays away', () => {
  it('when the refusal is told at the press', async () => {
    const app = await openApp();
    const dialog = await saveOnChequing(app, 'Market', '12.50', () => deleteChequing(app));
    expect(await within(dialog).findByText(ACCOUNT_GONE)).toHaveAttribute('role', 'alert');
    await app.settle();
    expect(screen.queryByText(/^Not saved:/)).toBeNull();
  });

  it('when storage failed and the change is saved later', async () => {
    const app = await openApp();
    app.refuse();
    await saveOnChequing(app, 'Market', '12.50');
    expect((await screen.findAllByText(KEPT_LINE))[0]).toBeVisible();
    await app.mend();
    expect(screen.queryByText(KEPT_LINE)).toBeNull();
    expect(screen.queryByText(/^Not saved:/)).toBeNull();
    expect(await app.query('SELECT title FROM entries')).toEqual([{ title: 'Market' }]);
  });
});
