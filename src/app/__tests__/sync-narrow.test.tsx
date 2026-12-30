/**
 * Plan §11 (QB2), 320 px: "buttons stack at full width, targets are at least 44 px, long Device
 * names and emails wrap". jsdom has no layout, so these rows read the classes that give it.
 */
import { cleanup, screen, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { setDevicePreferenceStatement } from '../../db/repositories/device-preferences-repository';
import { FAKE_REFRESH_ANSWER } from '../../db/testing/fake-login-port';

import { entryStatement } from '../../db/__tests__/helpers/sync-data';
import { createWorld, OTHER_PERSON, type World } from '../../db/__tests__/helpers/sync-devices';
import { removedElsewhere } from '../../db/__tests__/helpers/sync-scenarios';
import { BOXES, openBox } from './helpers/sync-boxes';
import * as state from './helpers/sync-notice-states';
import { must, noticeLine, openApp, SLOW } from './helpers/sync-screen';

vi.mock('@/shared/lib/sign-in-offered', () => ({ SIGN_IN_OFFERED: true }));

const world = createWorld();
const wide = window.matchMedia;
beforeEach(() => {
  window.matchMedia = ((query: string) => ({
    matches: false,
    media: query,
    addEventListener: () => undefined,
    removeEventListener: () => undefined,
  })) as unknown as typeof window.matchMedia;
});
afterEach(() => {
  cleanup();
  world.end();
  window.matchMedia = wide;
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
