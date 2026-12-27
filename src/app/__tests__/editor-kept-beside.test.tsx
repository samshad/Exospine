import { resolvedText } from '@/domain';
import { screen, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { KEPT_LINE } from './helpers/kept-app';
import {
  amountField,
  button,
  inEditor,
  type KeptApp,
  openEditor,
  press,
  typeAmount,
} from './helpers/kept-editor';
import { startClock } from './helpers/schedule-app';

let opened: KeptApp | undefined;
beforeEach(startClock);
afterEach(() => {
  opened?.stop();
  opened = undefined;
  vi.useRealTimers();
});

/** Presses rest for a moment after a dialog changed by itself. */
const rest = () => new Promise((done) => setTimeout(done, 600));

/** Opens `id`, presses `name` while storage is down, and leaves the editor. */
async function keptThenLeft(id: string, name: string, amount?: string) {
  const app = await openEditor(`/entries/${id}`, '/entries');
  opened = app;
  if (amount !== undefined) await typeAmount(app, amount);
  app.refuse();
  await press(app, name);
  if (screen.queryByRole('dialog', { name: /entry$/ }) !== null) {
    await app.user.click(button('Cancel'));
    await app.settle();
  }
  await rest();
  return app;
}

async function reopen(app: KeptApp, id: string) {
  await app.go(`/entries/${id}`);
  await screen.findByRole('dialog', { name: /entry$/ });
  await app.settle();
}

/** The Pay now or Skip of the row `title` on the Scheduled page. */
async function pressRow(app: KeptApp, title: string, name: string) {
  await app.go('/entries/scheduled');
  await app.settle();
  let row: HTMLElement | null = (await screen.findAllByText(title))[0] ?? null;
  while (row !== null && within(row).queryByRole('button', { name }) === null) {
    row = row.parentElement;
  }
  if (row === null) throw new Error(`No ${name} for ${title}.`);
  await app.user.click(within(row).getByRole('button', { name }));
  await app.settle();
}

const statusOf = (app: KeptApp, id: string) =>
  app.query(`SELECT amount, status FROM entries WHERE id = '${id}'`);
const PAID = resolvedText('pay', 'outflow');
const SKIPPED = resolvedText('skip', 'outflow');

describe('A row in the list whose write from an editor is kept', () => {
  it('Skip kept, then Pay now: the Skip stands, and is said only once it is stored', async () => {
    const app = await keptThenLeft('due', 'Skip');
    await pressRow(app, 'Rent', 'Pay now');
    expect(screen.queryByText(SKIPPED)).toBeNull();
    await app.mend();
    await app.retry();
    expect(await statusOf(app, 'due')).toEqual([{ amount: 900, status: 'skipped' }]);
    expect(screen.getAllByText(SKIPPED)).toHaveLength(1);
    expect(screen.queryByText(PAID)).toBeNull();
  });

  it('Mark paid with another amount kept, then Pay now: that amount is stored', async () => {
    const app = await keptThenLeft('due', 'Mark paid', '20');
    await pressRow(app, 'Rent', 'Pay now');
    expect(screen.queryByText(PAID)).toBeNull();
    await app.mend();
    await app.retry();
    expect(await statusOf(app, 'due')).toEqual([{ amount: 2000, status: 'posted' }]);
    expect(screen.getAllByText(PAID)).toHaveLength(1);
  });

  it('Skip kept, then Pay all due: the Skip stands', async () => {
    const app = await keptThenLeft('rep', 'Skip');
    await app.go('/entries/scheduled');
    await app.settle();
    await app.user.click(screen.getByRole('button', { name: /^Pay all due/ }));
    await app.settle();
    expect(screen.queryByText(SKIPPED)).toBeNull();
    await app.mend();
    await app.retry();
    expect(await statusOf(app, 'rep')).toEqual([{ amount: 500, status: 'skipped' }]);
    expect(screen.getAllByText(SKIPPED)).toHaveLength(1);
  });
});

it.each([
  ['Entry', 'due'],
  ['Transfer', 'mv-out'],
])('An %s whose Delete is kept is locked when opened again, and goes', async (_name, id) => {
  const app = await keptThenLeft(id, 'Delete');
  await reopen(app, id);
  expect(amountField()).toBeDisabled();
  for (const name of ['Save', 'Mark paid', 'Skip']) expect(button(name)).toBeDisabled();
  await app.mend();
  // There is nothing left to edit, so the second editor closes too.
  expect(screen.queryByRole('dialog', { name: /entry$/ })).toBeNull();
  await app.retry();
  expect(await statusOf(app, id)).toEqual([]);
});

describe('A person who cannot see the editor', () => {
  it('opened again while it is locked: the focus is on the line that says why', async () => {
    const app = await keptThenLeft('old', 'Save', '20');
    await reopen(app, 'old');
    expect(inEditor().getByText(KEPT_LINE).closest('[role="status"]')).toHaveFocus();
    await app.mend();
    expect(amountField()).toHaveFocus();
  });

  it('a save without an answer while storage fails: the line says so and takes the focus', async () => {
    const app = await openEditor('/entries/old');
    opened = app;
    await typeAmount(app, '20');
    app.refuse();
    await app.write('other', { sql: 'DELETE FROM entries WHERE 0' });
    const release = app.hold();
    await press(app);
    const line = inEditor().getByText(/not saved. Retrying…$/);
    expect(line.closest('[role="status"]')).toHaveFocus();
    release();
    await app.settle();
    expect(await statusOf(app, 'old')).toEqual([{ amount: 2000, status: 'posted' }]);
  });
});

it('A Transfer whose row cannot be read again is not opened with its old amount', async () => {
  const app = await keptThenLeft('mv-out', 'Save', '20');
  await reopen(app, 'mv-out');
  app.failNext(50, 'FROM entries WHERE id = ?');
  await app.mend();
  expect(await screen.findByText('Could not open the entry. Try again.')).toBeVisible();
});
