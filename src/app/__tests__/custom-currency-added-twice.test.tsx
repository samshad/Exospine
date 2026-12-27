/** A Custom Currency added again on a new visit of the page while the first is kept (#700). */
import { screen, within } from '@testing-library/react';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';

import { LIST_READ } from './helpers/custom-currency';
import { openKeptApp } from './helpers/kept-app';

beforeEach(() => {
  vi.useFakeTimers({ shouldAdvanceTime: true });
});
afterEach(() => {
  vi.useRealTimers();
});

type App = Awaited<ReturnType<typeof openKeptApp>>;

async function add(app: App, code: string, name = '') {
  await app.user.click(await screen.findByRole('button', { name: 'Add custom currency' }));
  const dialog = within(await screen.findByRole('dialog', { name: 'Add custom currency' }));
  await app.user.type(dialog.getByLabelText('Code'), code);
  if (name !== '') await app.user.type(dialog.getByLabelText('Name'), name);
  await app.user.click(dialog.getByRole('button', { name: 'Save' }));
  await app.settle();
}

/** `PTS` is added while storage refuses, the page is left, then `second` is added. */
async function addedAgain(second: string, name = '') {
  const app = await openKeptApp('/settings/formatting', []);
  await screen.findByRole('button', { name: 'Add custom currency' });
  app.refuse();
  await add(app, 'PTS', 'Points');
  await app.user.click(screen.getByRole('button', { name: 'Cancel' }));
  await app.go('/settings');
  await app.go('/settings/formatting');
  await add(app, second, name);
  return app;
}

async function landed(app: App) {
  await app.mend();
  await app.retry();
  const rows = await app.query('SELECT code, name FROM custom_currencies ORDER BY code');
  return { rows, unsaved: app.unsaved() };
}

const stored = (code: string, name: string) => ({ code, name });

it('one code added twice leaves nothing that waits for ever', async () => {
  const app = await addedAgain('PTS', 'Other');
  const dialog = within(screen.getByRole('dialog', { name: 'Add custom currency' }));
  expect(dialog.getByRole('alert')).toHaveTextContent('That currency code already exists.');
  expect(await landed(app)).toEqual({ rows: [stored('PTS', 'Points')], unsaved: 0 });
});

it('the same code in small letters is the same code', async () => {
  const app = await addedAgain('pts', 'Other');
  const dialog = within(screen.getByRole('dialog', { name: 'Add custom currency' }));
  expect(dialog.getByRole('alert')).toHaveTextContent('That currency code already exists.');
  expect(await landed(app)).toEqual({ rows: [stored('PTS', 'Points')], unsaved: 0 });
});

it('two codes added on two visits are both saved', async () => {
  const app = await addedAgain('MILES', 'Miles');
  expect(await landed(app)).toEqual({
    rows: [stored('MILES', 'Miles'), stored('PTS', 'Points')],
    unsaved: 0,
  });
});

it('an add that fails outright frees its code', async () => {
  const app = await openKeptApp('/settings/formatting', []);
  await screen.findByRole('button', { name: 'Add custom currency' });
  app.failNext(1, LIST_READ.source);
  await add(app, 'PTS', 'Points');
  const dialog = within(screen.getByRole('dialog', { name: 'Add custom currency' }));
  await app.user.click(dialog.getByRole('button', { name: 'Save' }));
  await app.settle();
  expect(await landed(app)).toEqual({ rows: [stored('PTS', 'Points')], unsaved: 0 });
});

it('a kept add that is given up for good frees its code', async () => {
  const app = await openKeptApp('/settings/formatting', []);
  await screen.findByRole('button', { name: 'Add custom currency' });
  app.refuse();
  await add(app, 'PTS', 'Points');
  await app.user.click(screen.getByRole('button', { name: 'Cancel' }));
  app.reset();
  app.work();
  await app.go('/settings');
  await app.go('/settings/formatting');
  await add(app, 'PTS', 'Again');
  expect(await landed(app)).toEqual({ rows: [stored('PTS', 'Again')], unsaved: 0 });
});
