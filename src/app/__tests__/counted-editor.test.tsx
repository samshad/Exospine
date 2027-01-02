/** #702: older Entries changed through the editor and the list, then the strip's answer. */
import { screen, within } from '@testing-library/react';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';

import {
  counted,
  type CountedApp,
  fakeToday,
  keepButton,
  openCountedApp,
  words,
} from './helpers/counted-app';

beforeEach(fakeToday);
afterEach(() => {
  vi.useRealTimers();
});

const SEED = counted('chq', 'Chequing');
const WAS = '$2,340.17 CAD';
const ADD = '/entries/new?date=2026-12-20';

async function add(app: CountedApp, amount: string) {
  await app.go(ADD);
  const dialog = within(await screen.findByRole('dialog', { name: 'New entry' }));
  await app.user.type(await dialog.findByLabelText('Amount'), amount);
  await app.user.click(dialog.getByRole('button', { name: 'Groceries' }));
  await app.user.click(dialog.getByRole('combobox', { name: 'Account' }));
  await app.user.click(await screen.findByRole('option', { name: /Chequing/ }));
  await app.user.click(dialog.getByRole('button', { name: 'Save' }));
  await app.settle();
}

it('a new older Entry: the strip, "Keep balance", the toast and the Account list', async () => {
  const app = await openCountedApp('/accounts/chq', SEED);
  await add(app, '50');
  await app.go('/accounts/chq');
  await app.strip(words('Chequing', WAS, '$2,290.17 CAD'));
  await app.user.click(keepButton());
  expect(await screen.findByText(`Balance corrected — ${WAS}`)).toBeInTheDocument();
  await app.noStrip();
  expect(await app.written()).toEqual([
    { account_id: 'chq', amount: 5000, direction: 'inflow', occurred_on: '2026-12-25' },
  ]);
  expect(await screen.findByText(WAS, { selector: 'span.text-4xl' })).toBeVisible();
  expect(screen.getByRole('button', { name: /chq-old/ })).toBeVisible();
});

it('old 50.00 moved to today: "Keep balance" lowers the balance of today by 50.00', async () => {
  const app = await openCountedApp('/entries/chq-old', SEED);
  const dialog = within(await screen.findByRole('dialog', { name: 'Edit entry' }));
  await app.user.click(await dialog.findByRole('button', { name: 'Today' }));
  await app.user.click(dialog.getByRole('button', { name: 'Save' }));
  await app.settle();
  await app.go('/accounts/chq');
  await app.strip(words('Chequing', WAS, '$2,390.17 CAD'));
  await app.user.click(keepButton());
  expect(await screen.findByText('Balance corrected — $2,290.17 CAD')).toBeInTheDocument();
  expect(await app.written()).toEqual([
    { account_id: 'chq', amount: 5000, direction: 'outflow', occurred_on: '2026-12-25' },
  ]);
});

// Ten in a row is in db/__tests__/counted-questions.test.tsx; the screen adds that the one strip moves.
it('older Entries one after the other: one strip, and its figure moves', async () => {
  const app = await openCountedApp('/accounts/chq', SEED);
  await add(app, '1');
  await app.strip(words('Chequing', WAS, '$2,339.17 CAD'));
  await add(app, '2');
  await app.strip(words('Chequing', WAS, '$2,337.17 CAD'));
  expect(await app.written()).toEqual([]);
});

it('"Undo" within the 5 seconds takes the strip away', async () => {
  const app = await openCountedApp('/entries', SEED);
  await app.user.click(await screen.findByRole('button', { name: /chq-old/ }));
  const dialog = within(await screen.findByRole('dialog', { name: 'Edit entry' }));
  await dialog.findByLabelText('Amount');
  await app.user.click(dialog.getByRole('button', { name: 'Delete' }));
  await app.strip(words('Chequing', WAS, '$2,390.17 CAD'));
  await app.user.click(screen.getByRole('button', { name: 'Undo' }));
  await app.noStrip();
  expect(await app.written()).toEqual([]);
});
