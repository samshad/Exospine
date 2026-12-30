/**
 * Plan §11 (QB2), 320 px: "buttons stack at full width, targets are at least 44 px, long Device
 * names and emails wrap". jsdom has no layout, so these rows read the classes that give it.
 */
import { cleanup, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { setDevicePreferenceStatement } from '../../db/repositories/device-preferences-repository';
import { FAKE_REFRESH_ANSWER } from '../../db/testing/fake-login-port';

import { deviceFiles, entryStatement } from '../../db/__tests__/helpers/sync-data';
import { createWorld, OTHER_PERSON, type World } from '../../db/__tests__/helpers/sync-devices';
import { removedElsewhere } from '../../db/__tests__/helpers/sync-scenarios';
import { BOXES, openBox } from './helpers/sync-boxes';
import { syncSection } from './helpers/sign-in-screen';
import * as state from './helpers/sync-notice-states';
import { DATA, must, noticeLine, openApp, pageDrawn, SLOW } from './helpers/sync-screen';

vi.mock('@/shared/lib/sign-in-offered', () => ({ SIGN_IN_OFFERED: true }));

const world = createWorld();
beforeEach(() => {
  vi.stubGlobal('matchMedia', (query: string) => ({
    matches: false,
    media: query,
    addEventListener: () => undefined,
    removeEventListener: () => undefined,
  }));
});
afterEach(() => {
  cleanup();
  world.end();
  vi.unstubAllGlobals();
});

/** 44 px is Tailwind's 11. */
const TALL = /^(min-h|h|size)-(11|12|14|16|\[(4[4-9]|[5-9]\d)px\])$/;
const WIDE = /^(max-[^:]+:)?w-full$/;
const STACK = /^(max-[^:]+:)?(flex-col(-reverse)?|grid)$/;
const WRAPS = /^(break-words|break-all|wrap-anywhere|wrap-break-word|\[overflow-wrap:anywhere\])$/;

const has = (element: Element | null, pattern: RegExp) =>
  [...(element?.classList ?? [])].some((one) => pattern.test(one));

function fitsNarrow(button: HTMLElement) {
  const seen = `${button.textContent}: "${button.className}" in "${button.parentElement?.className ?? ''}"`;
  expect.soft(has(button, TALL), `44 px: ${seen}`).toBe(true);
  expect
    .soft(has(button, WIDE) || has(button.parentElement, STACK), `full width: ${seen}`)
    .toBe(true);
}

/** The element or one around it breaks a word that has no space. */
function wraps(element: HTMLElement) {
  let at: HTMLElement | null = element;
  while (at && !has(at, WRAPS)) at = at.parentElement;
  expect(at, `wraps: "${element.textContent}"`).not.toBeNull();
}

const NOTICES = [
  { notice: 'erased', setUp: state.erased, text: /data was erased/, names: ['Answer'] },
  { notice: 'removed', setUp: state.removed, text: /removed from Sync/, names: ['Answer'] },
  { notice: 'wrong-account', setUp: state.wrongAccount, text: /syncs with/, names: ['Answer'] },
  { notice: 'join-choice', setUp: state.joinChoice, text: /both have data/, names: ['Answer'] },
  { notice: 'brake', setUp: state.braked, text: /Apply this here too/, names: ['Answer'] },
  { notice: 'newer-version', setUp: state.newerVersion, text: /Reload to/, names: ['Reload'] },
  {
    notice: 'sign-in-expired',
    setUp: state.expired,
    text: 'Sign-in expired',
    names: ['Sign in with Google'],
  },
  {
    notice: 'restored',
    setUp: state.restoredElsewhere,
    text: /restored from a Backup/,
    names: ['Download Safety Backup', 'Dismiss'],
  },
];

describe('§11 320 px: the buttons of a notice', () => {
  it.each(NOTICES)('$notice: at least 44 px and full width', async (entry) => {
    const { b } = await entry.setUp(world);
    await openApp(b);

    const line = noticeLine(await screen.findByText(entry.text, {}, SLOW));
    for (const name of entry.names) fitsNarrow(within(line).getByRole('button', { name }));
  });
});

describe('§11 320 px: the buttons of a box', () => {
  it.each(BOXES)('$notice: every button at least 44 px and full width', async (box) => {
    const { dialog } = await openBox(world, box);

    for (const button of within(dialog).getAllByRole('button')) {
      // The corner cross of a box is an icon, which stacks with nothing.
      if (button.textContent === 'Close' && button.querySelector('svg')) continue;
      fitsNarrow(button);
    }
  });
});

/** 40 characters without a space, the longest a Device name may be. */
const LONG_NAME = 'Study'.repeat(8);
const LONG_EMAIL = `${'longname'.repeat(8)}@example.com`;

async function longEmail(at: World) {
  const b = await at.device({
    account: { accountId: 'account-1', email: LONG_EMAIL },
    seed: [entryStatement('rent')],
  });
  b.login.answerRefresh({ status: 200, body: { ...FAKE_REFRESH_ANSWER, ...OTHER_PERSON } });
  return { b };
}

const longName = (at: World) =>
  removedElsewhere(at, 22, 21, [setDevicePreferenceStatement('syncDeviceName', LONG_NAME)]);

const LONG = [
  { what: 'a long email', box: 'wrong-account', setUp: longEmail, text: new RegExp(LONG_EMAIL) },
  { what: 'a long Device name', box: 'brake', setUp: longName, text: new RegExp(LONG_NAME) },
];

describe('§11 320 px: long names wrap', () => {
  it.each(LONG)('$what, in the pinned notice and in the box', async (entry) => {
    const found = BOXES.find((box) => box.notice === entry.box);
    if (!found) throw new Error('no such box (test)');
    const asks = found.asks.replace('person@example.com', LONG_EMAIL);
    const box = { ...found, setUp: entry.setUp, asks: asks.replace('Study laptop', LONG_NAME) };
    const { dialog } = await openBox(world, box);

    wraps(within(dialog).getByText(entry.text));
    wraps(must(screen.getAllByText(entry.text).find((one) => !dialog.contains(one))));
  });
});

/** A banner is in the flow of the page, so it pushes it down and covers nothing. */
function inFlow(element: HTMLElement) {
  for (let at: HTMLElement | null = element; at; at = at.parentElement) {
    expect.soft(has(at, /^(fixed|absolute|sticky)$/), `in flow: "${at.className}"`).toBe(false);
  }
}

describe('§11 320 px: banners and pinned notices', () => {
  it.each(NOTICES)('$notice: the banner pushes the page down', async (entry) => {
    const { b } = await entry.setUp(world);
    await openApp(b);

    inFlow(noticeLine(await screen.findByText(entry.text, {}, SLOW)));
  });

  it.each(NOTICES)('$notice pinned: at least 44 px and full width', async (entry) => {
    const { b } = await entry.setUp(world);
    await openApp(b, DATA);

    const found = await screen.findAllByText(entry.text, {}, SLOW);
    const name = must(entry.names[0]);
    const line = must(
      found.map(noticeLine).find((one) => within(one).queryByRole('button', { name })),
    );
    for (const name of entry.names) fitsNarrow(within(line).getByRole('button', { name }));
  });
});

/** `b`, signed in with a long email, on Data & Backup with its name read. */
async function longOnData() {
  const b = await world.device({
    account: { accountId: 'account-1', email: LONG_EMAIL },
    seed: [entryStatement('rent')],
  });
  await openApp(b, DATA);
  const section = await syncSection();
  await within(section).findByText(/^Up to date/, {}, SLOW);
  const field = within(section).getByLabelText('Device name');
  await waitFor(() => {
    expect(field).not.toHaveDisplayValue('');
  }, SLOW);
  return { b, section, field };
}

describe('§11 320 px: Data & Backup, Google Sync', () => {
  it('every button is at least 44 px', async () => {
    const { section } = await longOnData();

    const buttons = within(section).getAllByRole('button');
    expect(buttons.map((one) => one.textContent)).toContain('Save');
    for (const each of buttons) {
      expect.soft(has(each, TALL), `44 px: ${each.outerHTML.slice(0, 300)}`).toBe(true);
    }
  });

  it('the Device name field is at least 44 px', async () => {
    const { field } = await longOnData();

    expect(has(field, TALL), `44 px: ${field.className}`).toBe(true);
  });

  it('a long email and a long name of a damaged file wrap', async () => {
    const { b, section } = await longOnData();
    const own = must(deviceFiles(world.drive)[0]);
    world.drive.seed('v1-device-one.json', '{ not a file', {
      ...own.properties,
      deviceName: LONG_NAME,
    });
    await b.check();

    wraps(within(section).getByText(new RegExp(LONG_EMAIL)));
    wraps(await within(section).findByText(new RegExp(LONG_NAME), {}, SLOW));
  });
});

const SETTINGS_BOXES = ['Erase All Data', 'Clear This Device'];

async function settingsBox(name: string) {
  const b = await world.device({ seed: [entryStatement('rent')] });
  await openApp(b, '/settings');
  await pageDrawn();
  const open = await screen.findByRole('button', { name }, SLOW);
  await waitFor(() => {
    expect(open).toBeEnabled();
  }, SLOW);
  await userEvent.setup().click(open);
  return screen.findByRole('dialog', {}, SLOW);
}

describe('§11 320 px: the Erase and Clear boxes', () => {
  it.each(SETTINGS_BOXES)('%s: every button 44 px and full width', async (name) => {
    const dialog = await settingsBox(name);

    for (const button of within(dialog).getAllByRole('button')) {
      if (button.textContent === 'Close' && button.querySelector('svg')) continue;
      fitsNarrow(button);
    }
  });

  it.each(SETTINGS_BOXES)('%s: the typed word field is at least 44 px', async (name) => {
    const typed = within(await settingsBox(name)).getByRole('textbox');

    expect(has(typed, TALL), `44 px: ${typed.className}`).toBe(true);
  });
});
