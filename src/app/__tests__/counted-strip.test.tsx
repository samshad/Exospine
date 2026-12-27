/** #702: the counted-balance strip, through the real screens. */
import type { Statement } from '@/db';
import {
  accountStatement,
  createMemoryClient,
  entrySeed,
  testAccount,
  testEntry,
} from '@/db/testing';
import type { AccountId, CivilDate, EntryId, MinorUnits } from '@/domain';
import { screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';

import { memoryStart, ONBOARDED, renderApp } from './helpers/render-app';

const account = (id: string, name: string) =>
  accountStatement(testAccount({ id: id as AccountId, name }));

function entry(id: string, accountId: string, amount: number, date: string, fix = false) {
  return testEntry({
    id: id as EntryId,
    accountId: accountId as AccountId,
    amount: amount as MinorUnits,
    occurredOn: date as CivilDate,
    categoryId: null,
    direction: 'inflow',
    ...(fix ? { kind: 'balance-correction' as const } : {}),
  });
}

/** Counted on Dec 11 with $100.00 before it remembered; $50.00 before it is stored now. */
const moved = (id: string): Statement[] =>
  entrySeed([
    entry(`${id}-old`, id, 5000, '2026-12-01'),
    entry(`${id}-fix`, id, 500, '2026-12-11', true),
  ]);

const watch = (...ids: string[]): Statement => ({
  sql: `INSERT INTO device_preferences (key, value) VALUES ('countedBalances', ?)`,
  params: [
    JSON.stringify(Object.fromEntries(ids.map((id) => [id, [`${id}-fix`, '2026-12-11', 10000]]))),
  ],
});

const SEED = [...ONBOARDED, account('chq', 'Chequing'), ...moved('chq'), watch('chq')];

const text = (name: string) =>
  `You counted ${name} on Dec 11, 2026. Changes dated before then moved the balance on that day from $105.00 CAD to $55.00 CAD. Keep $105.00 CAD?`;

async function open(seed: readonly Statement[] = SEED) {
  const client = await createMemoryClient();
  const app = renderApp({
    path: '/accounts/chq',
    start: memoryStart(seed, undefined, () => Promise.resolve(client)),
  });
  const corrections = () =>
    client.query<{ amount: number; direction: string; occurred_on: string }>(
      `SELECT amount, direction, occurred_on FROM entries
       WHERE kind = 'balance-correction' AND id NOT LIKE '%-fix'`,
    );
  return { ...app, client, corrections, user: userEvent.setup() };
}

const gone = () =>
  waitFor(() => {
    expect(screen.queryByRole('button', { name: 'Keep balance' })).toBeNull();
  });

beforeEach(() => {
  vi.setSystemTime(new Date('2026-12-12T15:00:00Z'));
});
afterEach(() => {
  vi.useRealTimers();
});

it('asks with both figures, and "Keep balance" writes one row and says the total', async () => {
  const app = await open();
  expect(await screen.findByText(text('Chequing'))).toBeVisible();
  await app.user.click(screen.getByRole('button', { name: 'Keep balance' }));
  expect(await screen.findByText('Balance corrected \u2014 $105.00 CAD')).toBeInTheDocument();
  await gone();
  expect(await app.corrections()).toEqual([
    { amount: 5000, direction: 'inflow', occurred_on: '2026-12-11' },
  ]);
  expect(await screen.findByText('$105.00 CAD', { selector: 'span.text-4xl' })).toBeVisible();
});

it('is still there after a reload', async () => {
  const app = await open();
  await screen.findByText(text('Chequing'));
  app.unmount();
  renderApp({
    path: '/accounts/chq',
    start: memoryStart([], undefined, () => Promise.resolve(app.client)),
  });
  expect(await screen.findByText(text('Chequing'))).toBeVisible();
});

it('"Use new balance" ends the question and writes no row', async () => {
  const app = await open();
  await screen.findByText(text('Chequing'));
  await app.user.click(screen.getByRole('button', { name: 'Use new balance' }));
  await gone();
  expect(await app.corrections()).toEqual([]);
  expect(screen.queryByText(/^Balance corrected/)).toBeNull();
});

const strips = () => screen.queryAllByText(/^You counted /).map((node) => node.textContent);

it('shows one strip at a time for two Accounts, in Account order', async () => {
  const app = await open([
    ...ONBOARDED,
    account('chq', 'Chequing'),
    account('sav', 'Savings'),
    ...moved('chq'),
    ...moved('sav'),
    watch('chq', 'sav'),
  ]);
  await screen.findByText(text('Chequing'));
  expect(strips()).toEqual([text('Chequing')]);
  await app.user.click(screen.getByRole('button', { name: 'Keep balance' }));
  await screen.findByText(text('Savings'));
  expect(strips()).toEqual([text('Savings')]);
});
