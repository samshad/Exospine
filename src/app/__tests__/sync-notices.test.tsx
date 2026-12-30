/** Plan §11 B5 and B6 (QB2): every Sync notice alone, in the shell and on Data & Backup. */
import { act, cleanup, screen, waitFor, within } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { createWorld, type Device, type World } from '../../db/__tests__/helpers/sync-devices';
import { syncSection } from './helpers/sign-in-screen';
import * as state from './helpers/sync-notice-states';
import { DATA, noticeLine, openApp, SLOW, syncProblemLinks, must } from './helpers/sync-screen';

vi.mock('@/shared/lib/sign-in-offered', () => ({ SIGN_IN_OFFERED: true }));

const world = createWorld();
afterEach(() => {
  cleanup();
  world.end();
});

interface Case {
  notice: string;
  setUp: (world: World) => Promise<{ b: Device }>;
  /** The whole text of each line of the notice. */
  texts: readonly string[];
  button: readonly string[];
  /** The top bar link; SRS 03 leaves it off for `restored` and `safety-saved`. */
  link: boolean;
  /** How often the first line stands on Data & Backup: M5.1's sign-in state says "Sign-in expired" too. */
  onData?: number;
}

const CASES: readonly Case[] = [
  {
    notice: 'erased',
    setUp: state.erased,
    texts: ['Your Google Drive data was erased on another device. This device still has its data.'],
    button: ['Answer'],
    link: true,
  },
  {
    notice: 'removed',
    setUp: state.removed,
    texts: ['This device was removed from Sync. It still has its data.'],
    button: ['Answer'],
    link: true,
  },
  {
    notice: 'wrong-account',
    setUp: state.wrongAccount,
    texts: ['This device syncs with person@example.com.'],
    button: ['Answer'],
    link: true,
  },
  {
    notice: 'newer-version',
    setUp: state.newerVersion,
    texts: [
      'Newer schema version 999 detected in Phone (supported: 520)',
      'Reload to update Exospine.',
    ],
    button: ['Reload'],
    link: true,
  },
  {
    notice: 'join-choice',
    setUp: state.joinChoice,
    texts: [
      'This device and your Google Drive both have data. Combine them, or replace what is here?',
    ],
    button: ['Answer'],
    link: true,
  },
  {
    notice: 'brake',
    setUp: state.braked,
    texts: ['Study laptop deleted 21 items. Apply this here too?'],
    button: ['Answer'],
    link: true,
  },
  {
    notice: 'sign-in-expired',
    setUp: state.expired,
    texts: ['Sign-in expired'],
    button: ['Sign in with Google'],
    link: true,
    onData: 2,
  },
  {
    notice: 'restored',
    setUp: state.restoredElsewhere,
    texts: ['Your data was restored from a Backup'],
    button: ['Download Safety Backup', 'Dismiss'],
    link: false,
  },
];

const whole = (texts: readonly string[]) =>
  new RegExp(texts.map((one) => one.replace(/[.?()]/g, '\\$&')).join('\\s*'));

async function seeBanner(entry: Case) {
  const line = await screen.findByText(whole(entry.texts.slice(0, 1)), {}, SLOW);
  const banner = line.closest<HTMLElement>('[role="status"]');
  if (!banner) throw new Error('the banner is not role="status"');
  for (const text of entry.texts) expect(banner).toHaveTextContent(text);
  for (const name of entry.button) {
    expect(within(banner).getByRole('button', { name })).toBeEnabled();
  }
}

describe('§11 B5 one notice in the shell', () => {
  it.each(CASES)('$notice: the banner, its button and the top bar link', async (entry) => {
    const { b } = await entry.setUp(world);
    await openApp(b);

    await seeBanner(entry);
    if (entry.link) {
      expect(syncProblemLinks().length).toBeGreaterThan(0);
      for (const link of syncProblemLinks()) expect(link).toHaveAttribute('href', DATA);
    } else {
      expect(syncProblemLinks()).toEqual([]);
    }
  });

  it('currency-clash names the code and both Devices, with no button', async () => {
    const { b } = await state.currencyClash(world);
    await openApp(b);

    const line = await screen.findByText(/XYZ has different decimals/, {}, SLOW);
    const found = b.status().notices[0];
    if (found?.kind !== 'currency-clash') throw new Error('no clash');
    expect([...found.devices].sort()).toEqual(['Kitchen phone', 'Study laptop']);
    const [one, two] = found.devices;
    expect(line.textContent).toBe(
      `XYZ has different decimals on ${one} and ${two}. ` +
        'Sync is paused so that no amount is misread.',
    );
    const banner = line.closest<HTMLElement>('[role="status"]');
    expect(banner).not.toBeNull();
    expect(within(must(banner)).queryAllByRole('button')).toEqual([]);
    expect(syncProblemLinks().length).toBeGreaterThan(0);
  });

  it('safety-saved shows nothing in the shell, and no link', async () => {
    const { b } = await state.safetySaved(world);
    const app = await openApp(b);
    await waitFor(() => {
      expect(b.status().notices).toMatchObject([{ kind: 'safety-saved' }]);
    }, SLOW);

    expect(screen.queryByText('Safety Backup saved.')).not.toBeInTheDocument();
    expect(syncProblemLinks()).toEqual([]);
    await act(() => app.router.navigate(DATA));
    expect(await screen.findByText('Safety Backup saved.', {}, SLOW)).toBeInTheDocument();
  });
});

describe('§11 B6 one notice on Data & Backup', () => {
  it('currency-clash is pinned with its whole text, no button, and no banner', async () => {
    const { b } = await state.currencyClash(world);
    await openApp(b, DATA);

    const line = await screen.findByText(/XYZ has different decimals/, {}, SLOW);
    const found = b.status().notices[0];
    if (found?.kind !== 'currency-clash') throw new Error('no clash');
    const [one, two] = found.devices;
    expect(line.textContent).toBe(
      `XYZ has different decimals on ${one} and ${two}. ` +
        'Sync is paused so that no amount is misread.',
    );
    expect(screen.getAllByText(/XYZ has different decimals/)).toHaveLength(1);
    const section = await syncSection();
    expect(section.contains(line)).toBe(true);
    for (const name of ['Answer', 'Reload', 'Dismiss', 'Download Safety Backup']) {
      expect(within(section).queryByRole('button', { name })).not.toBeInTheDocument();
    }
  });

  it.each(CASES)('$notice is pinned with its button, and no banner', async (entry) => {
    const { b } = await entry.setUp(world);
    await openApp(b, DATA);

    const first = whole(entry.texts.slice(0, 1));
    await waitFor(() => {
      expect(screen.getAllByText(first)).toHaveLength(entry.onData ?? 1);
    }, SLOW);
    // The pinned notices stand above the sign-in state.
    const line = noticeLine(must(screen.getAllByText(first)[0]));
    for (const text of entry.texts) expect(line).toHaveTextContent(text);
    for (const name of entry.button) {
      expect(within(line).getByRole('button', { name })).toBeInTheDocument();
    }
    expect((await syncSection()).contains(line)).toBe(true);
  });
});
