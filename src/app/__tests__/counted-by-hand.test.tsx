/** #702: a count by hand in Correct balance, and a Transfer between two counted Accounts. */
import { fireEvent, screen, waitFor, within } from '@testing-library/react';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';

import {
  counted,
  type CountedApp,
  fakeToday,
  keepButton,
  openCountedApp,
  row,
  words,
} from './helpers/counted-app';

beforeEach(fakeToday);
afterEach(() => {
  vi.useRealTimers();
});

const WAS = '$2,340.17 CAD';
const ASKED = words('Chequing', WAS, '$2,290.17 CAD');

/** An open question, then a count by hand of `amount` on the day `pick` chooses. */
async function countByHand(amount: string, pick: 'Yesterday' | '2026-12-22') {
  const app = await openCountedApp('/accounts/chq', counted('chq', 'Chequing'));
  for (const statement of row('late', 'chq', -5000, '2026-12-20')) await app.meanwhile([statement]);
  await app.lookAgain();
  await app.strip(ASKED);
  await app.user.click(screen.getByRole('button', { name: 'Correct balance' }));
  const dialog = within(await screen.findByRole('dialog', { name: 'Correct balance' }));
  await dialog.findByText('Balance now');
  if (pick === 'Yesterday') await app.user.click(dialog.getByRole('button', { name: pick }));
  else fireEvent.change(dialog.getByLabelText('Pick a date'), { target: { value: pick } });
  await app.settle();
  await app.user.type(dialog.getByLabelText('Counted balance'), amount);
  await app.user.click(dialog.getByRole('button', { name: 'Correct balance' }));
  await app.settle();
  await waitFor(() => {
    expect(screen.queryByRole('dialog')).toBeNull();
  });
  return app;
}

const stillAsks = async (app: CountedApp) => {
  await app.settle();
  await app.strip(ASKED);
};

it('a count that matches on the counted day ends the question, with no row', async () => {
  const app = await countByHand('2290.17', 'Yesterday');
  await app.noStrip();
  expect(await app.written()).toEqual([]);
});

it('a count that matches on an earlier day leaves the question', async () => {
  const app = await countByHand('2200', '2026-12-22');
  await stillAsks(app);
  expect(await app.written()).toEqual([]);
});

it('a count that differs writes one row and ends the question', async () => {
  const app = await countByHand('2000', 'Yesterday');
  await app.noStrip();
  expect(await app.written()).toEqual([
    { account_id: 'chq', amount: 29017, direction: 'outflow', occurred_on: '2026-12-25' },
  ]);
});

it('a Transfer between two counted Accounts: one strip, then the other', async () => {
  const seed = [...counted('chq', 'Chequing'), ...counted('sav', 'Savings')];
  const app = await openCountedApp('/entries', seed, 2);
  await app.go('/entries/new?mode=transfer&from=chq');
  const dialog = within(await screen.findByRole('dialog', { name: 'New entry' }));
  await app.user.type(await dialog.findByLabelText('Amount'), '50');
  fireEvent.change(dialog.getByLabelText('Pick a date'), { target: { value: '2026-12-20' } });
  await app.user.click(screen.getByRole('combobox', { name: 'To' }));
  await app.user.click(await screen.findByRole('option', { name: /Savings/ }));
  await app.user.click(dialog.getByRole('button', { name: 'Save' }));
  await app.settle();
  await app.strip(ASKED);
  await app.user.click(keepButton());
  await app.strip(words('Savings', WAS, '$2,390.17 CAD'));
  await app.user.click(keepButton());
  await app.noStrip();
  expect(await app.written()).toEqual([
    { account_id: 'chq', amount: 5000, direction: 'inflow', occurred_on: '2026-12-25' },
    { account_id: 'sav', amount: 5000, direction: 'outflow', occurred_on: '2026-12-25' },
  ]);
});
