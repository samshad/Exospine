/** An Account merge refused on the fresh rows names its reason, once, and changes nothing (#738). */
import { accountStatement, testAccount } from '@/db/testing';
import type { AccountId } from '@/domain';
import { screen, waitFor, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { KEPT_LINE, openKeptApp } from './helpers/kept-app';

beforeEach(() => {
  vi.useFakeTimers({ shouldAdvanceTime: true, toFake: ['Date'] });
});
afterEach(() => {
  vi.useRealTimers();
});

const account = (id: string, name: string) =>
  testAccount({ id: id as AccountId, name, isDefault: false });
const SEED = [account('x-food', 'Zed Food'), account('x-pets', 'Zed Pets')].map(accountStatement);

/** As a real write: `updated_at` moves, so a kept batch is held back. */
const set = (change: string, ...ids: string[]) => ({
  sql: `UPDATE accounts SET ${change}, updated_at = updated_at + 1 WHERE id IN ('${ids.join("','")}')`,
});
const close = (...ids: string[]) => set('is_closed = 1', ...ids);
const drop = (id: string) => ({ sql: `DELETE FROM accounts WHERE id = '${id}'` });
const closeRenamed = set("is_closed = 1, name = 'New Name'", 'x-food');
const makeDefault = set('is_default = 1', 'x-pets');
const euro = set("currency = 'EUR'", 'x-food');

const FAILED = 'Could not merge accounts';
const GONE = 'The account no longer exists.';

type App = Awaited<ReturnType<typeof openKeptApp>>;

/** "Zed Pets" into "Zed Food", up to the last button. */
async function openMerge() {
  const app = await openKeptApp('/accounts/x-pets', SEED);
  await app.user.click(await screen.findByRole('button', { name: 'Merge into…' }));
  const picker = await screen.findByRole('dialog', { name: 'Merge "Zed Pets" into' });
  await app.user.click(within(picker).getByRole('button', { name: /Zed Food/ }));
  const confirm = await screen.findByRole('dialog', { name: 'Merge into "Zed Food"?' });
  const press = within(confirm).getByRole('button', { name: 'Merge' });
  await waitFor(() => {
    expect(press).toBeEnabled();
  });
  return { app, press };
}

/** Every row a merge may touch. */
async function rows(app: App) {
  const tables = ['accounts', 'entries', 'loans', 'delete_markers', 'device_preferences'];
  return Promise.all(tables.map((table) => app.query(`SELECT * FROM ${table}`)));
}

async function toldOnce(sentence: string) {
  expect(await screen.findByText(sentence, {}, { timeout: 4000 })).toBeVisible();
  expect(screen.getAllByText(sentence)).toHaveLength(1);
  expect(screen.getAllByText(FAILED)).toHaveLength(1);
  expect(screen.queryByText(/^Merged into/)).toBeNull();
}

const REFUSED = [
  ['the target is closed', close('x-food'), 'Zed Food is closed.'],
  ['the source is closed', close('x-pets'), 'Zed Pets is closed.'],
  ['both are closed', close('x-food', 'x-pets'), 'Zed Food is closed.'],
  ['the target is closed under a new name', closeRenamed, 'New Name is closed.'],
  ['the target is gone', drop('x-food'), GONE],
  ['the source is gone', drop('x-pets'), GONE],
  ['the currencies differ', euro, 'Not saved.'],
  ['the source is the Default Account', makeDefault, 'Not saved.'],
] as const;

describe('an Account merge somebody waits on', () => {
  it.each(REFUSED)('says why when %s', async (_name, change, sentence) => {
    const { app, press } = await openMerge();
    await app.meanwhile([change]);
    const before = await rows(app);
    await app.user.click(press);
    await toldOnce(sentence);
    expect(await rows(app)).toEqual(before);
  });
});

/** Pressed while storage refuses writes, so the merge is kept. */
async function keptMerge() {
  const { app, press } = await openMerge();
  app.refuse();
  await app.user.click(press);
  await screen.findByText(KEPT_LINE);
  return app;
}

describe('an Account merge that was kept', () => {
  it.each(
    REFUSED.flatMap((refused) => [
      [...refused, 'on the page', false] as const,
      [...refused, 'with the page left', true] as const,
    ]),
  )('says why when %s, %s', async (_name, change, sentence, _where, left) => {
    const app = await keptMerge();
    if (left) await app.go('/accounts');
    app.work();
    await app.meanwhile([change]);
    const before = await rows(app);
    await app.retry();
    await toldOnce(sentence);
    expect(await rows(app)).toEqual(before);
  });

  it.each([
    ['nothing else changed', []],
    ['the target was closed after it', [close('x-food')]],
    ['the target was deleted after it', [drop('x-food')]],
  ])('that landed although its answer was lost is never told as refused: %s', async (_n, after) => {
    const { app, press } = await openMerge();
    app.loseAnswer();
    await app.user.click(press);
    await screen.findByText(KEPT_LINE);
    await app.meanwhile(after);
    await app.retry();
    await waitFor(() => {
      expect(app.unsaved()).toBe(0);
    });
    await app.settle();
    expect(await app.query("SELECT id FROM accounts WHERE id = 'x-pets'")).toEqual([]);
    expect(screen.queryByText(GONE)).toBeNull();
    expect(screen.queryByText(FAILED)).toBeNull();
  });
});
