/**
 * Plan §10, "Save waiting in the Save Tracker", and Boss Man, 2026-12-30, "Restore while a save
 * hangs": Restore on a tied Device, Clear This Device and Erase All Data give up after 10 s, and
 * nothing of them runs later, also when the save answers after all.
 */
import { act, cleanup, screen, waitFor } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { addEntry, entryStatement, holdings } from '../../db/__tests__/helpers/sync-data';
import { createWorld, type Device } from '../../db/__tests__/helpers/sync-devices';
import { fileNames, seedOtherFiles } from '../../db/__tests__/helpers/sync-replace-rows';
import { backupOf, epochMarker, safetyFiles } from '../../db/__tests__/helpers/sync-scenarios';
import { recordDownloads } from './helpers/restore-clear-app';
import * as danger from './helpers/sync-danger';
import * as hang from './helpers/sync-hang';
import { inDrive, money, reasons } from './helpers/sync-outcomes';
import { DATA, SLOW } from './helpers/sync-screen';

vi.mock('@/shared/lib/sign-in-offered', () => ({ SIGN_IN_OFFERED: true }));

const world = createWorld();
afterEach(() => {
  vi.useRealTimers();
  cleanup();
  world.end();
  vi.restoreAllMocks();
});

/** An open box with a word to type. */
type Typed = Awaited<ReturnType<typeof danger.openErase>> & { user: danger.User; word: string };

/**
 * Presses `confirm` while a save hangs, sees the box give up, lets the save answer, and checks
 * that nothing of the action happened.
 */
async function pressedWhileHanging(b: Device, box: Typed, where?: hang.Where) {
  const before = await holdings(b);
  const files = danger.driveNow(world);
  const answer = await hang.hangSave(b);
  await box.user.type(box.field, box.word);
  hang.fakeTime();

  await box.user.click(box.confirm);
  await hang.givesUp(box.dialog, box.confirm, where);
  await hang.answersLate(answer, box.dialog, box.confirm, where);

  await b.quiet();
  expect(await holdings(b)).toEqual(before);
  expect(danger.driveNow(world)).toEqual(files);
  expect(b.status().job).toBeNull();
  expect(b.login.count('signOut')).toBe(0);
}

/** The second press; the typed word is typed again where the box emptied it. */
async function pressedAgain({ user, field, confirm, word }: Typed) {
  if ((field as HTMLInputElement).value !== word) {
    await user.clear(field);
    await user.type(field, word);
  }
  await user.click(confirm);
}

describe('§10 a save hangs: the Danger zone and Restore give up after 10 s', () => {
  it('Restore on a tied Device; a second press restores', async () => {
    const a = await world.device({ seed: [entryStatement('rent')] });
    const backup = await backupOf(a);
    await addEntry(a, 'later', 1000, { amount: 1300 as never });
    await a.quiet();
    const b = await world.device();
    const downloads = recordDownloads();
    const { user } = await danger.show(b, DATA);
    const box = { ...(await danger.openRestore(user, b, backup)), user, word: 'RESTORE' };

    await pressedWhileHanging(b, box);
    await pressedAgain(box);

    await waitFor(async () => {
      expect(await money(b)).toEqual({ rent: 1200 });
    }, SLOW);
    await waitFor(() => {
      expect(b.status().job).toBeNull();
    }, SLOW);
    await act(() => a.check());
    expect(await money(a)).toEqual({ rent: 1200 });
    expect(danger.restoreCopies(world)).toEqual([{ rent: 1200, later: 1300 }]);
    expect(await inDrive(world.drive, b)).toEqual({ rent: 1200 });
    expect(downloads).toEqual([]);
  });

  it('Clear This Device, never offering to go on without a Safety Backup', async () => {
    const { a, b } = await danger.twoInStep(world);
    // "mine" waits for Drive, so this Clear needs a Safety Backup.
    b.net.setOffline(true);
    await addEntry(b, 'mine', 1000, { amount: 1300 as never });
    await b.quiet();
    const { user } = await danger.show(b, danger.SETTINGS, { from: '/overview' });
    const box = { ...(await danger.openClear(user)), user, word: 'CLEAR' };

    await pressedWhileHanging(b, box, 'toast');
    expect(screen.queryByText(/Clear this device anyway/)).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Clear Anyway' })).not.toBeInTheDocument();
    expect(safetyFiles(world.drive)).toEqual([]);
    b.net.setOffline(false);
    await pressedAgain(box);

    await waitFor(async () => {
      expect(await money(b)).toEqual({});
    }, SLOW);
    await waitFor(() => {
      expect(b.login.count('signOut')).toBe(1);
    }, SLOW);
    expect(reasons(world.drive)).toEqual(['clear']);
    await act(() => a.check());
    expect(await money(a)).toMatchObject({ rent: 1200 });
  });

  it('Erase All Data; a second press erases', async () => {
    const { a, b } = await danger.twoInStep(world);
    seedOtherFiles(world.drive);
    const { user } = await danger.show(b, danger.SETTINGS, { from: '/overview' });
    const box = { ...(await danger.openErase(user)), user, word: 'ERASE' };

    await pressedWhileHanging(b, box);
    await pressedAgain(box);

    await waitFor(async () => {
      expect(await money(b)).toEqual({});
    }, SLOW);
    await waitFor(() => {
      expect(b.login.count('signOut')).toBe(1);
    }, SLOW);
    expect(epochMarker(world.drive)).toMatchObject([{ epoch: 1, erasedEpoch: 1 }]);
    expect(fileNames(world.drive)).toEqual(['v1-epoch.json']);
    await act(() => a.check());
    expect(await money(a)).toEqual({ rent: 1200 });
  });
});
