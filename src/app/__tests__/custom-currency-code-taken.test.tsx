/** A code that a kept add or edit is about to take is not given to another Custom Currency (#700). */
import { screen, waitFor, within } from '@testing-library/react';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';

import { custom } from './helpers/custom-currency';
import { openKeptApp } from './helpers/kept-app';

const TAKEN = 'That currency code already exists.';

let opened: { readonly stop: () => void } | undefined;
beforeEach(() => {
  vi.useFakeTimers({ shouldAdvanceTime: true });
});
afterEach(() => {
  opened?.stop();
  opened = undefined;
  vi.useRealTimers();
});

type App = Awaited<ReturnType<typeof openKeptApp>>;

/** Two currencies are stored, MIL and GEM, and storage refuses. */
async function start() {
  const app = await openKeptApp('/settings/formatting', [
    custom('m', 'MIL', 0),
    custom('g', 'GEM', 0),
  ]);
  opened = app;
  await screen.findByRole('button', { name: 'Edit MIL' });
  app.refuse();
  return app;
}

/** The page is opened anew, `button` is pressed, and its dialog is saved with `code` and `name`. */
async function save({ user, go, settle }: App, button: string, code: string, name: string) {
  await go('/settings');
  await go('/settings/formatting');
  await user.click(await screen.findByRole('button', { name: button }));
  const dialog = within(await screen.findByRole('dialog'));
  const field = dialog.getByLabelText('Code');
  await waitFor(() => {
    expect(field).toBeEnabled();
  });
  await user.clear(field);
  await user.type(field, code);
  await user.clear(dialog.getByLabelText('Name'));
  await user.type(dialog.getByLabelText('Name'), name);
  await user.click(dialog.getByRole('button', { name: 'Save' }));
  await settle();
  const taken = dialog.queryByText(TAKEN) !== null;
  await user.click(dialog.getByRole('button', { name: 'Cancel' }));
  return taken;
}

async function landed(app: App) {
  await app.mend();
  await app.retry();
  const rows = await app.query('SELECT id, code, name FROM custom_currencies ORDER BY code');
  return { rows, unsaved: app.unsaved() };
}

const GEM = { id: 'g', code: 'GEM', name: 'GEM' };
const MIL = { id: 'm', code: 'MIL', name: 'MIL' };
const EDITED = { id: 'm', code: 'PTS', name: 'First' };

it('an edit does not take the code of an add that waits', async () => {
  const app = await start();
  expect(await save(app, 'Add custom currency', 'PTS', 'First')).toBe(false);
  expect(await save(app, 'Edit MIL', 'PTS', 'Second')).toBe(true);
  expect(await landed(app)).toEqual({
    rows: [GEM, MIL, { id: expect.any(String) as string, code: 'PTS', name: 'First' }],
    unsaved: 0,
  });
});

it.each(['Add custom currency', 'Edit GEM'])(
  '%s does not take the code of an edit that waits',
  async (button) => {
    const app = await start();
    expect(await save(app, 'Edit MIL', 'PTS', 'First')).toBe(false);
    expect(await save(app, button, 'PTS', 'Second')).toBe(true);
    expect(await landed(app)).toEqual({ rows: [GEM, EDITED], unsaved: 0 });
  },
);

it('a code that a waiting edit will free is still taken', async () => {
  const app = await start();
  expect(await save(app, 'Edit MIL', 'PTS', 'First')).toBe(false);
  expect(await save(app, 'Add custom currency', 'MIL', 'Second')).toBe(true);
  expect(await landed(app)).toEqual({ rows: [GEM, EDITED], unsaved: 0 });
});

it('the same currency edited to the same code again: the newer edit is stored', async () => {
  const app = await start();
  expect(await save(app, 'Edit MIL', 'PTS', 'First')).toBe(false);
  expect(await save(app, 'Edit MIL', 'PTS', 'Second')).toBe(false);
  expect(await landed(app)).toEqual({ rows: [GEM, { ...EDITED, name: 'Second' }], unsaved: 0 });
});

it('an edit that goes back to its old code frees the one it was about to take', async () => {
  const app = await start();
  expect(await save(app, 'Edit MIL', 'PTS', 'First')).toBe(false);
  expect(await save(app, 'Edit MIL', 'MIL', 'Back')).toBe(false);
  expect(await save(app, 'Add custom currency', 'PTS', 'Added')).toBe(false);
  expect(await landed(app)).toEqual({
    rows: [
      GEM,
      { ...MIL, name: 'Back' },
      { id: expect.any(String) as string, code: 'PTS', name: 'Added' },
    ],
    unsaved: 0,
  });
});
