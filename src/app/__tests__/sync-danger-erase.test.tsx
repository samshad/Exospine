/**
 * Plan §11 B8 and Texts, §10 "Erase All Data": the Danger zone row, its box, one Erase per press,
 * offline, and an Erase that is not finished.
 */
import { act, cleanup, screen, waitFor, within } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { createWorld } from '../../db/__tests__/helpers/sync-devices';
import { fileNames, seedOtherFiles } from '../../db/__tests__/helpers/sync-replace-rows';
import { epochMarker } from '../../db/__tests__/helpers/sync-scenarios';
import { memoryStart, ONBOARDED, renderApp } from './helpers/render-app';
import * as danger from './helpers/sync-danger';
import { money } from './helpers/sync-outcomes';
import { DATA, pageDrawn, SLOW } from './helpers/sync-screen';

const signIn = vi.hoisted(() => ({ offered: true }));
vi.mock('@/shared/lib/sign-in-offered', () => ({
  get SIGN_IN_OFFERED() {
    return signIn.offered;
  },
}));

const world = createWorld();
afterEach(() => {
  cleanup();
  world.end();
  signIn.offered = true;
  vi.restoreAllMocks();
});

const ROW_HINT = 'Erase your Google Drive data and this device';
const GOES =
  'Your data in Google Drive, Safety Backups included, is deleted. ' +
  'The data on this device is deleted too, and you are signed out.';
const OTHERS =
  'Your other devices keep their data and stop syncing until you choose what to do there.';
const UNFINISHED = 'Erase All Data is not finished. It goes on by itself.';
const ENTERED = 'What you enter on this device until then is removed too.';
const FINISHES =
  'Erase All Data is not finished. ' +
  'Signing in with person@example.com finishes it and clears this device.';
const OFFLINE = 'Google Drive is unavailable while offline';

async function opened() {
  const { a, b } = await danger.twoInStep(world);
  const { app, user } = await danger.show(b, danger.SETTINGS, { from: '/overview' });
  return { a, b, app, user };
}

describe('§11 when the Danger zone has "Erase All Data"', () => {
  it.each([
    { offered: true, shown: 1 },
    { offered: false, shown: 0 },
  ])('a Device without a tie, sign-in offered $offered: $shown', async ({ offered, shown }) => {
    signIn.offered = offered;
    renderApp({ path: danger.SETTINGS, start: memoryStart(ONBOARDED) });
    await screen.findByRole('button', { name: danger.CLEAR }, SLOW);
    await pageDrawn();

    await waitFor(() => {
      expect(screen.queryAllByRole('button', { name: danger.ERASE })).toHaveLength(shown);
    }, SLOW);
    expect(screen.queryAllByText(ROW_HINT)).toHaveLength(shown);
  });

  it('a tied Device has it, also with sign-in not offered', async () => {
    signIn.offered = false;
    await opened();

    expect(await screen.findByRole('button', { name: danger.ERASE }, SLOW)).toBeInTheDocument();
    expect(screen.getByText(ROW_HINT)).toBeVisible();
  });
});

describe('§11 the Erase box', () => {
  it('says what goes and what stays', async () => {
    const { user } = await opened();
    const box = await danger.openErase(user);

    expect(box.dialog).toHaveAccessibleName(danger.ERASE);
    expect(within(box.dialog).getByText(OTHERS)).toBeVisible();
    expect(within(box.dialog).queryByText(ENTERED)).not.toBeInTheDocument();
  });

  // Boss Man's new text: red until Frontend changes the app.
  it('has the new text about Drive and this device', async () => {
    const { user } = await opened();
    const box = await danger.openErase(user);

    expect(within(box.dialog).getByText(GOES)).toBeVisible();
  });

  it('needs ERASE typed exactly', async () => {
    const { user } = await opened();
    const box = await danger.openErase(user);

    for (const word of ['ERAS', 'erase', 'Erase', 'ERASE ALL']) {
      await user.clear(box.field);
      await user.type(box.field, word);
      expect(box.confirm, word).toBeDisabled();
    }
    await user.clear(box.field);
    await user.type(box.field, 'ERASE');
    expect(box.confirm).toBeEnabled();
  });

  it('erases once, however often it is pressed', async () => {
    const { a, b, user } = await opened();
    // A Safety Backup and the other files an Erase must delete (plan §10).
    seedOtherFiles(world.drive);
    const release = world.drive.hold('remove');
    const box = await danger.openErase(user);
    await user.type(box.field, 'ERASE');

    await user.click(box.confirm);
    await user.click(box.confirm);
    await user.keyboard('{Enter}');
    release();

    await waitFor(async () => {
      expect(await money(b)).toEqual({});
    }, SLOW);
    await waitFor(() => {
      expect(b.login.count('signOut')).toBe(1);
    }, SLOW);
    expect(epochMarker(world.drive)).toMatchObject([{ epoch: 1, erasedEpoch: 1 }]);
    await act(() => a.check());
    expect(await money(a)).toEqual({ rent: 1200 });
    expect(a.status().notices.map((one) => one.kind)).toEqual(['erased']);
    expect(fileNames(world.drive)).toEqual(['v1-epoch.json']);
  });

  it('offline says so and erases nothing', async () => {
    const { b, user } = await opened();
    const files = danger.driveNow(world);
    b.net.setOffline(true);
    b.login.goOffline();
    vi.spyOn(navigator, 'onLine', 'get').mockReturnValue(false);
    const box = await danger.openErase(user);
    await user.type(box.field, 'ERASE');
    await user.click(box.confirm);

    expect(await screen.findByText(OFFLINE, { exact: false }, SLOW)).toBeVisible();
    vi.spyOn(navigator, 'onLine', 'get').mockReturnValue(true);
    b.net.setOffline(false);
    b.login.goOnline();
    await act(() => b.check());
    expect(await money(b)).toEqual({ rent: 1200 });
    expect(danger.driveNow(world)).toEqual(files);
    expect(b.status().job).toBeNull();
  });
});

describe('§10 an Erase that is not finished', () => {
  it.each(['signed in', 'signed out'])(
    '%s: Data & Backup says so, also after a Reload, and the Erase box warns',
    async (state) => {
      const { b } = await danger.unfinishedErase(world);
      if (state === 'signed out') await act(() => b.database.session.signOut());
      const { app, user } = await danger.show(b, DATA);

      // Signed out it cannot go on by itself, and the builders' line says what finishes it.
      const line = state === 'signed in' ? UNFINISHED : FINISHES;
      expect(await screen.findByText(line, {}, SLOW)).toBeVisible();
      await act(() => app.reload());
      await pageDrawn();
      expect(await screen.findByText(line, {}, SLOW)).toBeVisible();

      await act(async () => app.router.navigate(danger.SETTINGS));
      await user.click(await screen.findByRole('button', { name: danger.ERASE }, SLOW));
      const dialog = await screen.findByRole('dialog', { name: danger.ERASE }, SLOW);
      if (state === 'signed in') {
        // Whole and exact (the builders' "Texts not in the plan").
        expect(within(dialog).getByText(`${UNFINISHED} ${ENTERED}`)).toBeVisible();
      } else {
        expect(dialog).toHaveTextContent('Erase All Data is not finished.');
        expect(dialog).toHaveTextContent(ENTERED);
      }
      expect(within(dialog).queryByRole('textbox')).not.toBeInTheDocument();
      expect(await money(b)).toEqual({ rent: 1200 });
      expect(b.status().job).toBe('erase');
    },
  );
});
