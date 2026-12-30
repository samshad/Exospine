/**
 * Plan §10 "Clear This Device, tied with changes waiting | Try the Safety Backup; if it fails, say
 * so and let the person decide", §11 Texts, and the builders' texts while an Erase is not finished.
 */
import { act, cleanup, screen, waitFor, within } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { addEntry } from '../../db/__tests__/helpers/sync-data';
import { createWorld, type Device } from '../../db/__tests__/helpers/sync-devices';
import { safetyFiles } from '../../db/__tests__/helpers/sync-scenarios';
import * as danger from './helpers/sync-danger';
import { money, reasons } from './helpers/sync-outcomes';
import { SLOW } from './helpers/sync-screen';

vi.mock('@/shared/lib/sign-in-offered', () => ({ SIGN_IN_OFFERED: true }));

const world = createWorld();
afterEach(() => {
  cleanup();
  world.end();
});

const FAILED = "Couldn't save a Safety Backup. Clear this device anyway?";
const ANYWAY = 'Clear Anyway';
const STOPS =
  'Erase All Data is not finished. Clearing this device stops it. ' +
  'Files that are not deleted yet stay in Google Drive.';

/** `b` is offline with a "mine" of 13.00 that Drive does not have; its Clear is confirmed. */
async function askedAnyway() {
  const { a, b } = await danger.twoInStep(world);
  b.net.setOffline(true);
  await addEntry(b, 'mine', 1000, { amount: 1300 as never });
  await b.quiet();
  const { app, user } = await danger.show(b, danger.SETTINGS, { from: '/overview' });
  const box = await danger.openClear(user);
  await user.type(box.field, 'CLEAR');
  expect(screen.queryByText(FAILED)).not.toBeInTheDocument();
  await user.click(box.confirm);
  expect(await screen.findByText(FAILED, {}, SLOW)).toBeVisible();
  return { a, b, app, user };
}

const kept = async (b: Device) => {
  expect(await money(b)).toEqual({ rent: 1200, mine: 1300 });
  expect(b.login.count('signOut')).toBe(0);
  expect(safetyFiles(world.drive)).toEqual([]);
};

describe('§10 Clear This Device when the Safety Backup cannot be saved', () => {
  it('clears nothing until the person decides', async () => {
    const { b } = await askedAnyway();

    expect(screen.getByRole('button', { name: ANYWAY })).toBeEnabled();
    await kept(b);
  });

  it.each(['Cancel', 'Escape', 'Back'])('closed with %s keeps all data', async (how) => {
    const { a, b, app, user } = await askedAnyway();

    if (how === 'Back') await act(async () => app.router.navigate(-1));
    else if (how === 'Escape') await user.keyboard('{Escape}');
    else await user.click(within(screen.getByRole('dialog')).getByRole('button', { name: how }));

    await danger.noBox();
    await kept(b);
    b.net.setOffline(false);
    await act(() => b.check());
    await act(() => a.check());
    await kept(b);
    expect(await money(a)).toEqual({ rent: 1200, mine: 1300 });
  });

  it('"Clear Anyway" clears this Device and signs it out, and nothing else', async () => {
    const { a, b, user } = await askedAnyway();
    const files = danger.driveNow(world);

    // Drive can be reached again, so a deletion there would be seen.
    b.net.setOffline(false);
    await user.click(screen.getByRole('button', { name: ANYWAY }));

    await waitFor(async () => {
      expect(await money(b)).toEqual({});
    }, SLOW);
    await waitFor(() => {
      expect(b.login.count('signOut')).toBe(1);
    }, SLOW);
    await act(() => b.check());
    expect(await money(b)).toEqual({});
    expect(danger.driveNow(world)).toEqual(files);
    expect(reasons(world.drive)).toEqual([]);
    await act(() => a.check());
    expect(await money(a)).toEqual({ rent: 1200 });
  });
});

describe('Clear This Device while an Erase All Data is not finished', () => {
  it.each(['signed in', 'signed out'])(
    '%s: says what stays in Drive, and the Erase is stopped',
    async (state) => {
      const { a, b } = await danger.unfinishedErase(world);
      if (state === 'signed out') await act(() => b.database.session.signOut());
      const { user } = await danger.show(b, danger.SETTINGS, { from: '/overview' });
      const box = await danger.openClear(user);
      expect(within(box.dialog).getByText(STOPS)).toBeVisible();
      const files = danger.driveNow(world);
      const sent = b.net.sent.length;

      await user.type(box.field, 'CLEAR');
      await user.click(box.confirm);

      await waitFor(async () => {
        expect(await money(b)).toEqual({});
      }, SLOW);
      await waitFor(() => {
        expect(b.status().job).toBeNull();
      }, SLOW);
      // The files prove nothing while `remove` is held: none was sent since the word was typed.
      await waitFor(() => {
        expect(b.login.count('signOut')).toBeGreaterThan(0);
      }, SLOW);
      expect(b.net.sent.slice(sent).filter((one) => one.op === 'remove')).toEqual([]);
      expect(danger.driveNow(world)).toEqual(files);
      await act(() => a.check());
      expect(await money(a)).toEqual({ rent: 1200 });
    },
  );
});
