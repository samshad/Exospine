/**
 * Plan §11 B8 and §10 (QB2): the Restore box with and without a tie, and what a tied Restore that
 * does not happen says.
 */
import { act, cleanup, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { addEntry, entryStatement } from '../../db/__tests__/helpers/sync-data';
import { createWorld } from '../../db/__tests__/helpers/sync-devices';
import { backupOf } from '../../db/__tests__/helpers/sync-scenarios';
import { memoryStart, ONBOARDED, renderApp } from './helpers/render-app';
import { recordDownloads } from './helpers/restore-clear-app';
import * as danger from './helpers/sync-danger';
import { inDrive, money, reasons } from './helpers/sync-outcomes';
import { DATA, SLOW } from './helpers/sync-screen';

vi.mock('@/shared/lib/sign-in-offered', () => ({ SIGN_IN_OFFERED: true }));

const world = createWorld();
afterEach(() => {
  cleanup();
  world.end();
  vi.restoreAllMocks();
});

const CHECKBOX = 'Download a Safety Backup of my current data first';
const ALSO = 'This also replaces the data on your other devices.';
const SAVED_FIRST = 'A Safety Backup is saved to Google Drive first.';
const PREFIX = "Couldn't restore backup: ";

/** `a` and `b` hold `rent` 12.00 and `later` 13.00; the Backup was made when there was `rent`. */
async function tied() {
  const a = await world.device({ seed: [entryStatement('rent')] });
  const backup = await backupOf(a);
  await addEntry(a, 'later', 1000, { amount: 1300 as never });
  await a.quiet();
  const b = await world.device();
  return { a, b, backup };
}

const BOTH = { rent: 1200, later: 1300 };

async function boxOn(state: 'signed in' | 'signed out' = 'signed in') {
  const { a, b, backup } = await tied();
  if (state === 'signed out') await b.database.session.signOut();
  const downloads = recordDownloads();
  const { app, user } = await danger.show(b, DATA);
  const box = await danger.openRestore(user, b, backup);
  return { a, b, app, user, box, downloads };
}

type Held = Awaited<ReturnType<typeof boxOn>>;

async function restore({ user, box }: Held) {
  await user.type(box.field, 'RESTORE');
  await user.click(box.confirm);
}

/** Nothing changed on either Device or in Drive, and no file went to this Device. */
async function nothingChanged({ a, b, downloads }: Held, files: object) {
  await act(() => b.check());
  await act(() => a.check());
  expect(await money(b)).toEqual(BOTH);
  expect(await money(a)).toEqual(BOTH);
  expect(danger.driveNow(world)).toEqual(files);
  expect(downloads).toEqual([]);
  expect(b.status().job).toBeNull();
}

describe('§11 the Restore box', () => {
  it('without a tie is as before, checkbox included', async () => {
    const seed = [...ONBOARDED, entryStatement('mine')];
    renderApp({ path: DATA, start: memoryStart(seed) });
    const user = userEvent.setup();
    const source = await world.device();
    const box = await danger.openRestore(user, source);

    expect(within(box.dialog).getByRole('checkbox', { name: CHECKBOX })).toBeChecked();
    expect(within(box.dialog).queryByText(ALSO)).not.toBeInTheDocument();
    expect(within(box.dialog).queryByText(SAVED_FIRST)).not.toBeInTheDocument();
  });

  it.each(['signed in', 'signed out'] as const)(
    'tied and %s has the two lines in place of the checkbox',
    async (state) => {
      const { box } = await boxOn(state);

      expect(within(box.dialog).queryByRole('checkbox')).not.toBeInTheDocument();
      expect(within(box.dialog).getByText(ALSO)).toBeVisible();
      expect(within(box.dialog).getByText(SAVED_FIRST)).toBeVisible();
    },
  );

  it('tied: restores on both, with a Safety Backup in Drive and no file downloaded', async () => {
    const held = await boxOn();

    await restore(held);

    await waitFor(async () => {
      expect(await money(held.b)).toEqual({ rent: 1200 });
    }, SLOW);
    await waitFor(() => {
      expect(held.b.status().job).toBeNull();
    }, SLOW);
    await act(() => held.a.check());
    expect(await money(held.a)).toEqual({ rent: 1200 });
    expect(held.downloads).toEqual([]);
    // Exactly one Safety Backup of this Restore (the other Device's take-over leaves its own).
    expect(danger.restoreCopies(world)).toEqual([BOTH]);
    for (const device of [held.a, held.b]) {
      await waitFor(async () => {
        expect(await inDrive(world.drive, device)).toEqual({ rent: 1200 });
      }, SLOW);
    }
  });

  // Plan §11 B6: nothing can be asked for while the first status is read.
  it('cannot be asked for before the first Sync status', async () => {
    const { b, backup } = await tied();
    const { app, user } = await danger.show(b, DATA, { unread: true });
    const files = danger.driveNow(world);
    const box = await danger.openRestore(user, b, backup);
    await user.type(box.field, 'RESTORE');

    expect(box.confirm).toBeDisabled();
    await user.type(box.field, '{Enter}');
    await user.click(box.confirm);
    await act(() => b.check());
    expect(await money(b)).toEqual(BOTH);
    expect(danger.driveNow(world)).toEqual(files);

    act(() => {
      app.read();
    });
    await waitFor(() => {
      expect(within(box.dialog).getByText(ALSO)).toBeVisible();
    }, SLOW);
    expect(within(box.dialog).getByText(SAVED_FIRST)).toBeVisible();
    expect(box.field).toHaveDisplayValue('');
    await user.type(box.field, 'RESTORE');
    expect(box.confirm).toBeEnabled();
  });
});

describe('§10 a tied Restore that does not happen', () => {
  it('offline says so, and changes nothing', async () => {
    const held = await boxOn();
    const files = danger.driveNow(world);
    held.b.net.setOffline(true);
    held.b.login.goOffline();
    vi.spyOn(navigator, 'onLine', 'get').mockReturnValue(false);

    await restore(held);

    const text = await screen.findByText(/Google Drive is unavailable while offline/, {}, SLOW);
    expect(text).toBeVisible();
    vi.spyOn(navigator, 'onLine', 'get').mockReturnValue(true);
    held.b.net.setOffline(false);
    held.b.login.goOnline();
    await nothingChanged(held, files);
  });

  it.each([
    {
      when: 'the Safety Backup fails',
      fault: (held: Held) => {
        held.b.net.failAt('create');
        return () => undefined;
      },
      says: `${PREFIX}Couldn't save a Safety Backup, so nothing was changed.`,
    },
    {
      when: 'storage refuses the write',
      fault: (held: Held) => held.b.disk.refuseWrites(/DELETE FROM books/),
      says: `${PREFIX}it could not be saved. Nothing was changed. Try again.`,
    },
  ])('$when: "$says"', async ({ fault, says }) => {
    const held = await boxOn();
    const files = danger.driveNow(world);
    const allow = fault(held);

    await restore(held);

    const alert = await screen.findByRole('alert', {}, SLOW);
    expect(alert.textContent).toBe(says);
    if (says.includes('could not be saved')) {
      // The copy stays; once storage is back, no Restore runs after all.
      expect(reasons(world.drive)).toEqual(['restore']);
      const saved = danger.driveNow(world);
      expect(saved).toMatchObject(files);
      allow();
      await nothingChanged(held, saved);
      return;
    }
    await nothingChanged(held, files);
  });

  it('with a save waiting: "Exospine is still saving. Try again in a moment."', async () => {
    const held = await boxOn();
    let release: () => void = () => undefined;
    const gate = new Promise<void>((done) => (release = done));
    held.b.disk.meanwhile(/INTO entries/, () => gate);
    const saving = addEntry(held.b, 'mine', 1000, { amount: 1400 as never });
    const files = danger.driveNow(world);

    await restore(held);

    // Nothing is copied or replaced while the save is under way.
    await new Promise((done) => setTimeout(done, 500));
    expect(await money(held.b)).toEqual(BOTH);
    expect(danger.driveNow(world)).toEqual(files);
    expect(held.downloads).toEqual([]);
    release();
    await saving;

    // Plan §10: "The action waits for `settle`, else does not start". No source gives a time,
    // so after the release either is right, whole: it restores, or it says why it did not.
    const says = `${PREFIX}Exospine is still saving. Try again in a moment.`;
    await waitFor(async () => {
      const restored = held.b.status().job === null && !('later' in (await money(held.b)));
      expect(restored || screen.queryByText(says) !== null).toBe(true);
    }, SLOW);
    const refused = screen.queryByText(says) !== null;
    const left = refused ? { ...BOTH, mine: 1400 } : { rent: 1200 };
    await act(() => held.b.check());
    await act(() => held.a.check());
    expect(await money(held.b)).toEqual(left);
    expect(await money(held.a)).toEqual(left);
    // The one copy holds the save that was under way; a refused Restore saves none.
    expect(danger.restoreCopies(world)).toEqual(refused ? [] : [{ ...BOTH, mine: 1400 }]);
    expect(held.downloads).toEqual([]);
  });
});
