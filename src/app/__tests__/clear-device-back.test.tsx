/** Back while Clear This Device runs, and the other leaves of Settings (#700). */
import type { StartupResult } from '@/db';
import { act, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it } from 'vitest';

import { memoryStart, ONBOARDED, renderApp } from './helpers/render-app';
import { confirmClear, faultyApp, isClear, type User } from './helpers/restore-clear-app';
import { TAX_ON } from './helpers/tax-entry-seed';

const FAILED = "Couldn't clear this device. Nothing was changed. Try again.";
const RATE_EDITOR = '/settings/tax-rates/new';

/** The app at `path`, with `from` one step behind it. */
function open(path = '/settings', from = '/entries', start?: () => Promise<StartupResult>) {
  const app = faultyApp();
  const view = renderApp({ path, from, historyKey: 'k1', start: start ?? app.start });
  const go = (to: number | string) =>
    act(async () => {
      await (typeof to === 'number' ? view.router.navigate(to) : view.router.navigate(to));
      // The router does not wait for a step in the history.
      await new Promise((done) => setTimeout(done, 100));
    });
  const at = () => view.router.state.location.pathname;
  return { ...app, go, at, user: userEvent.setup() };
}

/** Confirms a clear whose write waits until it is released or failed. */
async function holdClear(app: ReturnType<typeof open>) {
  let release: () => void = () => undefined;
  let fail: () => void = () => undefined;
  const held = new Promise<void>((resolve, reject) => {
    release = resolve;
    fail = () => {
      reject(new Error('disk full'));
    };
  });
  app.control.on = (s) => (isClear(s) ? held : undefined);
  await confirmClear(app.user);
  await screen.findByRole('button', { name: 'Clearing…' });
  return { release, fail };
}

function expectStillClearing(at: () => string) {
  expect(at()).toBe('/settings');
  expect(screen.getByRole('heading', { name: 'Clear this device?' })).toBeInTheDocument();
  expect(screen.getByRole('button', { name: 'Clearing…' })).toBeInTheDocument();
}

const settings = () => screen.findByRole('button', { name: 'Clear This Device' });
const discardQuestion = () => screen.findByRole('dialog', { name: 'Discard changes?' });

async function openAndCancelDialog(user: User) {
  await user.click(await settings());
  await user.click(await screen.findByRole('button', { name: 'Cancel' }));
}

describe('Back while the device is being cleared', () => {
  it('stays on Settings, once and twice, and the clear then ends on the welcome', async () => {
    const app = open();
    await settings();
    const clear = await holdClear(app);

    await app.go(-1);
    expectStillClearing(app.at);
    await app.go(-1);
    expectStillClearing(app.at);

    clear.release();
    expect(await screen.findByRole('heading', { name: 'Welcome to Exospine' })).toBeInTheDocument();
  });

  it('works again after a failed clear', async () => {
    const app = open();
    await settings();
    const clear = await holdClear(app);
    await app.go(-1);
    clear.fail();
    expect(await screen.findByText(FAILED)).toBeInTheDocument();
    expect(app.at()).toBe('/settings');

    await app.go(-1);

    expect(app.at()).toBe('/entries');
  });
});

describe('Back on Settings with no clear running', () => {
  it('leaves an untouched page', async () => {
    const app = open();
    await settings();

    await app.go(-1);

    expect(app.at()).toBe('/entries');
  });

  it('leaves after the Clear dialog was opened and cancelled', async () => {
    const app = open();
    await openAndCancelDialog(app.user);

    await app.go(-1);

    expect(app.at()).toBe('/entries');
  });
});

describe('An editor over Settings keeps its own Discard question', () => {
  it.each(['opened from Settings', 'loaded at its address'])(
    'asks on Back from the Tax Rate editor, %s',
    async (how) => {
      const direct = how === 'loaded at its address';
      const taxed = memoryStart([...ONBOARDED, TAX_ON]);
      const app = direct
        ? open(RATE_EDITOR, '/settings', taxed)
        : open('/settings', '/entries', taxed);
      if (!direct) {
        await settings();
        await app.go(RATE_EDITOR);
      }
      await app.user.type(await screen.findByLabelText('Name'), 'Federal GST');

      await app.go(-1);

      expect(await discardQuestion()).toBeInTheDocument();
      expect(app.at()).toBe(RATE_EDITOR);
    },
  );

  it('asks on Back from an Entry editor after the Clear dialog was cancelled', async () => {
    const app = open();
    await openAndCancelDialog(app.user);
    await app.go('/entries');
    await app.go('/entries/new');
    await app.user.type(await screen.findByLabelText('Amount'), '12');

    await app.go(-1);

    expect(await discardQuestion()).toBeInTheDocument();
    expect(app.at()).toBe('/entries/new');
  });
});
