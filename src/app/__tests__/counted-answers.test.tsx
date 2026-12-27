/** #702: an answer from the strip that is refused, kept by the Save Tracker, or not checked. */
import {
  CORRECTION_EARLIER_NOT_SAVED_TEXT,
  CORRECTION_REFUSED_TEXT,
  CORRECTION_UNCHECKED_TEXT,
} from '@/shared/lib/correction-text';
import { screen, waitFor } from '@testing-library/react';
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
import { threeTries, wait } from './helpers/correct-balance-app';

beforeEach(fakeToday);
afterEach(() => {
  vi.useRealTimers();
});

const WAS = '$2,340.17 CAD';
const ASKED = words('Chequing', WAS, '$2,290.17 CAD');
const SAID = `Balance corrected — ${WAS}`;
const ONE_ROW = { amount: 5000, direction: 'inflow', occurred_on: '2026-12-25' };

/** $50.00 more spent before the count, as another change behind the screen. */
async function spend(app: CountedApp, account: string, id: string) {
  for (const statement of row(id, account, -5000, '2026-12-20')) await app.meanwhile([statement]);
}

async function ask() {
  const app = await openCountedApp('/accounts/chq', counted('chq', 'Chequing'));
  await spend(app, 'chq', 'late');
  await app.lookAgain();
  await app.strip(ASKED);
  return app;
}

it('a refusal because the figures changed: the text, and the strip with the new figures', async () => {
  const app = await ask();
  await spend(app, 'chq', 'later');
  await app.user.click(keepButton());
  expect(await screen.findByRole('alert')).toHaveTextContent(
    CORRECTION_REFUSED_TEXT['balance-changed'],
  );
  await app.strip(words('Chequing', WAS, '$2,240.17 CAD'));
  expect(await app.written()).toEqual([]);
});

it.each([
  ['Keep balance', [{ account_id: 'chq', ...ONE_ROW }]],
  ['Use new balance', []],
])('storage refuses, then recovers: "%s" is saved once', async (answer, rows) => {
  const app = await ask();
  app.refuse();
  await app.user.click(screen.getByRole('button', { name: answer }));
  await app.settle();
  expect(keepButton()).toBeDisabled();
  expect(screen.getByRole('button', { name: 'Use new balance' })).toBeDisabled();
  await app.mend();
  await app.noStrip();
  expect(await app.written()).toEqual(rows);
  if (rows.length > 0) expect(await screen.findByText(SAID)).toBeInTheDocument();
  else expect(screen.queryByText(SAID)).toBeNull();
});

it('a late answer is told although its strip is no longer the one shown', async () => {
  const seed = [...counted('chq', 'Chequing'), ...counted('sav', 'Savings')];
  const app = await openCountedApp('/accounts/chq', seed, 2);
  await spend(app, 'sav', 'late-sav');
  await app.lookAgain();
  await app.strip(words('Savings', WAS, '$2,290.17 CAD'));
  app.refuse();
  await app.user.click(keepButton());
  await app.settle();
  await spend(app, 'chq', 'late-chq');
  await app.lookAgain();
  await app.strip(ASKED);
  await app.mend();
  expect(await screen.findByText(SAID)).toBeInTheDocument();
  expect(await app.written()).toEqual([{ account_id: 'sav', ...ONE_ROW }]);
  await app.strip(ASKED);
});

it('a save that cannot be checked says so, once written', async () => {
  const app = await ask();
  app.failNext(3, 'AS landed', 1);
  await app.user.click(keepButton());
  await threeTries();
  await waitFor(() => {
    expect(screen.getByText(CORRECTION_UNCHECKED_TEXT)).toBeInTheDocument();
  });
  expect(await app.written()).toEqual([{ account_id: 'chq', ...ONE_ROW }]);
});

it('after one that could not be checked, a refused press on the same strip says why', async () => {
  const app = await ask();
  // The figures move right before the write, so it lands nothing, and it cannot be checked.
  const [sooner] = row('sooner', 'chq', -5000, '2026-12-20');
  if (!sooner) throw new Error('no statement');
  app.changeBefore(sooner);
  app.failNext(3, 'AS landed', 1);
  await app.user.click(keepButton());
  await threeTries();
  expect(await screen.findByText(CORRECTION_UNCHECKED_TEXT)).toBeInTheDocument();
  app.work();
  await app.strip(words('Chequing', WAS, '$2,240.17 CAD'));
  await spend(app, 'chq', 'later');

  await app.user.click(keepButton());

  expect(await screen.findByRole('alert')).toHaveTextContent(
    CORRECTION_REFUSED_TEXT['balance-changed'],
  );
  expect(screen.queryByText(CORRECTION_EARLIER_NOT_SAVED_TEXT)).toBeNull();
  expect(await app.written()).toEqual([]);
});

it('the late answer of the first press, after a refused second one, is told as the earlier one', async () => {
  const app = await ask();
  app.refuse();
  await app.user.click(keepButton());
  await app.settle();
  await spend(app, 'chq', 'sooner');
  app.failNext(3, 'AS landed');
  await app.mend();
  await threeTries();
  expect(await screen.findByText(CORRECTION_UNCHECKED_TEXT)).toBeInTheDocument();
  await app.strip(words('Chequing', WAS, '$2,240.17 CAD'));
  await spend(app, 'chq', 'later');
  await waitFor(() => {
    expect(keepButton()).toBeEnabled();
  });
  await app.user.click(keepButton());
  const reason = CORRECTION_REFUSED_TEXT['balance-changed'];
  expect(await screen.findByRole('alert')).toHaveTextContent(reason);
  expect(screen.queryByText(CORRECTION_EARLIER_NOT_SAVED_TEXT)).toBeNull();

  // The check of the first press is tried again every 30 s.
  await wait(31_000);

  expect(await screen.findByText(CORRECTION_EARLIER_NOT_SAVED_TEXT)).toBeInTheDocument();
  expect(screen.getByRole('alert')).toHaveTextContent(reason);
  expect(await app.written()).toEqual([]);
});
