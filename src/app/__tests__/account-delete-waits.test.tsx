/** Delete of an Account while an edit of it still waits to be saved (#700). */
import { heldRows } from '@/components/domain/held-rows';
import { accountStatement, testAccount } from '@/db/testing';
import type { AccountId } from '@/domain';
import { act, screen, waitFor, within } from '@testing-library/react';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';

import { KEPT_LINE, openKeptApp } from './helpers/kept-app';
import { startClock } from './helpers/schedule-app';

type App = Awaited<ReturnType<typeof openKeptApp>>;
let opened: App | undefined;
beforeEach(startClock);
afterEach(() => {
  opened?.stop();
  opened = undefined;
  vi.useRealTimers();
});

const SEED = [
  accountStatement(testAccount({ id: 'trip' as AccountId, name: 'Trip' })),
  accountStatement(testAccount({ id: 'other' as AccountId, name: 'Other', sortOrder: 1 })),
];

const open = async (path = '/accounts') => {
  const app = await openKeptApp('/accounts', SEED);
  opened = app;
  await screen.findByRole('navigation', { name: 'Workspaces' });
  await app.go(path);
  return app;
};
const deleteButton = () => screen.findByRole('button', { name: 'Delete' });
const press = async (app: App) => {
  await app.user.click(await deleteButton());
  await app.settle();
};
/** `id` renamed to "Travel" in its form, saved while storage refuses, and left. */
const waitingRename = async (app: App, id = 'trip') => {
  await app.go(`/accounts/${id}/edit`);
  const dialog = within(await screen.findByRole('dialog', { name: 'Edit account' }));
  const name = await dialog.findByLabelText('Name');
  await app.user.clear(name);
  await app.user.type(name, 'Travel');
  app.refuse();
  await app.user.click(dialog.getByRole('button', { name: 'Save' }));
  await app.settle();
  await app.user.click(dialog.getByRole('button', { name: 'Cancel' }));
  await app.settle();
};
const bin = async (app: App) => JSON.stringify(await app.query('SELECT * FROM recently_deleted'));
const names = (app: App) => app.query("SELECT name FROM accounts WHERE id = 'trip'");
/** An edit of "trip" that is held from here until the returned function is called. */
const holdTrip = () => {
  let settle: () => void = () => undefined;
  void heldRows.hold(
    ['trip'],
    new Promise<void>((done) => {
      settle = done;
    }),
  );
  return async () => {
    await act(async () => {
      settle();
      await Promise.resolve();
    });
  };
};

it('never puts the old name in the bin beside "Saved."', async () => {
  const app = await open();
  await waitingRename(app);
  await app.go('/accounts/trip');
  await press(app);
  await app.mend();

  expect(await screen.findByText('Saved.')).toBeVisible();
  expect(await bin(app)).not.toContain('Trip');
  expect(await names(app)).toEqual([{ name: 'Travel' }]);
});

it('says why it is off, and is on again when the edit lands: the bin holds the new name', async () => {
  const app = await open();
  await waitingRename(app);
  await app.go('/accounts/trip');
  const button = await deleteButton();
  expect(button).toHaveAttribute('aria-disabled', 'true');
  // The save banner says it too.
  expect(within(screen.getByRole('main')).getByRole('status')).toHaveTextContent(KEPT_LINE);
  button.focus();

  await app.mend();
  await waitFor(() => {
    expect(button).not.toHaveAttribute('aria-disabled');
  });
  expect(button).toHaveFocus();
  expect(screen.queryByText(KEPT_LINE)).toBeNull();

  await press(app);
  expect(await bin(app)).toContain('Travel');
  await app.user.click(await screen.findByRole('button', { name: 'Undo' }));
  await app.settle();
  expect(await names(app)).toEqual([{ name: 'Travel' }]);
});

it('is on again when the edit is refused for good: the bin holds the old name', async () => {
  const app = await open();
  await waitingRename(app);
  await app.go('/accounts/trip');
  await app.meanwhile([
    {
      sql: `INSERT INTO delete_markers (id, table_name, row_id, deleted_at, created_at, updated_at)
        VALUES ('gone', 'accounts', 'no-more', 1, 1, 1)`,
    },
  ]);
  app.changeWithin({
    sql: `INSERT INTO entries (id, account_id, direction, amount, currency, occurred_on,
        created_at, updated_at)
      VALUES ('bad', 'no-more', 'expense', 1, 'CAD', '2026-01-01', 1, 1)`,
  });
  await app.retry();
  const button = await deleteButton();
  await waitFor(() => {
    expect(button).not.toHaveAttribute('aria-disabled');
  });
  app.work();

  await press(app);
  expect(await bin(app)).toContain('Trip');
  expect(screen.queryByText('Saved.')).toBeNull();
});

it("stays on while another Account's edit waits", async () => {
  const app = await open();
  await waitingRename(app, 'other');
  await app.go('/accounts/trip');
  expect(await deleteButton()).not.toHaveAttribute('aria-disabled');
  app.work();

  await press(app);
  expect(await bin(app)).toContain('Trip');
});

it('is off without a word during a normal save, and keeps the focus', async () => {
  const app = await open('/accounts/trip');
  const button = await deleteButton();
  button.focus();
  const settle = holdTrip();

  await waitFor(() => {
    expect(button).toHaveAttribute('aria-disabled', 'true');
  });
  expect(button).toHaveFocus();
  expect(screen.queryByText(KEPT_LINE)).toBeNull();
  await app.user.keyboard('{Enter}');
  await app.settle();
  expect(await bin(app)).toBe('[]');

  await settle();
  expect(button).not.toHaveAttribute('aria-disabled');
  expect(button).toHaveFocus();
});

it('asks again at a press that comes before the button is drawn off', async () => {
  const app = await open('/accounts/trip');
  const button = await deleteButton();
  let settle: () => Promise<void> = () => Promise.resolve();
  act(() => {
    settle = holdTrip();
    button.click();
  });
  await app.settle();

  expect(await bin(app)).toBe('[]');
  await settle();
});
