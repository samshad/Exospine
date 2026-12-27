import { resolvedText } from '@/domain';
import { SAVED_TEXT } from '@/shared/lib/common-texts';
import { holdEntryAmount } from '@/shared/lib/entry-amount';
import { screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { ACCOUNT_GONE } from './helpers/deleted-account';
import { KEPT_LINE } from './helpers/kept-app';
import {
  amountField,
  button,
  inEditor,
  type KeptApp,
  openEditor,
  press,
  queryEditor,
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

it.each([
  ['Receive', 'pay', 'inflow', 'posted', ['wage']],
  ['Skip', 'skip', 'outflow', 'skipped', ['rep']],
  ['Mark paid', 'pay', 'outflow', 'posted', ['mv-in', 'mv-out']],
] as const)(
  '%s kept in the open editor: locked, then it closes and says so once',
  async (name, action, direction, status, ids) => {
    const app = await openEditor(`/entries/${ids.at(-1) ?? ''}`);
    opened = app;
    app.refuse();
    await press(app, name);
    expect(amountField()).toBeDisabled();
    expect(button(name)).toBeDisabled();
    expect(button('Save')).toBeDisabled();
    expect(inEditor().getByText(KEPT_LINE)).toBeVisible();
    expect(screen.queryByText(resolvedText(action, direction))).toBeNull();

    await app.mend();
    await app.retry();
    expect(queryEditor()).toBeNull();
    expect(screen.getAllByText(resolvedText(action, direction))).toHaveLength(1);
    const list = ids.map((id) => `'${id}'`).join();
    expect(await app.query(`SELECT status FROM entries WHERE id IN (${list})`)).toEqual(
      ids.map(() => ({ status })),
    );
    expect(app.unsaved()).toBe(0);
  },
);

it('Opened again, then its save is refused: on again with the stored values', async () => {
  const app = await openEditor('/entries/old', '/entries');
  opened = app;
  await app.user.click(inEditor().getByRole('combobox', { name: 'Account' }));
  await app.user.click(await screen.findByRole('option', { name: /Chequing/ }));
  await typeAmount(app, '20');
  app.refuse();
  await press(app);
  await app.user.click(button('Cancel'));
  await app.settle();
  await rest();
  await app.go('/entries/old');
  await screen.findByRole('dialog', { name: /entry$/ });
  await app.settle();
  expect(amountField()).toBeDisabled();

  // Another Device deletes the Account it was moved to, not the one it is stored on.
  await app.meanwhile([
    { sql: "DELETE FROM entries WHERE id LIKE 'mv-%'" },
    {
      sql: `INSERT INTO delete_markers (id, table_name, row_id, deleted_at, created_at, updated_at)
        VALUES ('gone-chq', 'accounts', 'chq', 1, 1, 1)`,
    },
    { sql: "DELETE FROM accounts WHERE id = 'chq'" },
  ]);
  await app.mend();
  expect(await screen.findAllByText(new RegExp(ACCOUNT_GONE))).toHaveLength(1);
  expect(screen.queryByText(SAVED_TEXT)).toBeNull();
  expect(amountField()).toBeEnabled();
  expect(amountField()).toHaveValue('7.00');
  expect(button('Save')).toBeEnabled();
  expect(inEditor().queryByText(KEPT_LINE)).toBeNull();
  expect(await app.query("SELECT amount FROM entries WHERE id = 'old'")).toEqual([{ amount: 700 }]);
});

describe('A held Goal amount and a kept "Save & add another"', () => {
  const PATH = '/entries/new?goal=g1&category=cat-pay';

  async function openHeld() {
    const app = await openEditor('/entries/old', '/entries');
    opened = app;
    await app.go(-1);
    await app.settle();
    const state = holdEntryAmount(1000);
    const show = async () => {
      await app.go(PATH, state);
      await screen.findByRole('dialog', { name: 'New entry' });
      await app.settle();
    };
    await show();
    expect(amountField()).toHaveValue('10.00');
    app.refuse();
    await press(app, 'Save & add another');
    return { app, show };
  }

  it('is used up once it lands in the open editor', async () => {
    const { app, show } = await openHeld();
    expect(amountField()).toHaveValue('10.00');
    await app.mend();
    expect(amountField()).toHaveValue('');
    await app.go('/entries');
    await show();
    expect(amountField()).toHaveValue('');
  });

  it('is used up too when the editor was left before it landed', async () => {
    const { app, show } = await openHeld();
    await app.go('/entries');
    await app.mend();
    await show();
    expect(amountField()).toHaveValue('');
  });
});
