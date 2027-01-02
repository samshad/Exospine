/**
 * An editor with Attachments, in the whole app, on a Device of the Sync harness whose files go to
 * the fake Drive for Attachments.
 *
 *   const world = createWorld();                  // afterEach(() => endAttachments(world))
 *   const app = await openAttachments(world, 'entry', { stored: [{ name: 'a.pdf' }] });
 *   await pick(app.user, 'File', { name: 'b.png' });
 *   await save(app.user);
 *   await app.read();                             // entries, links, removed, trashed
 *
 * A Device of the caller's own, for sign-in states or a second Device:
 *
 *   const made = await attachmentDevice(world, 'entry', { stored });
 *   made.device.login.answerRefresh(...);
 *   const app = await openAttachments(made, 'entry');     // no `stored`, `more` or Device options
 *   const second = await uploadDevice(world, {}, made.drive);   // joins; same fake Drive
 */
import { onlineManager } from '@tanstack/react-query';
import { act, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { vi } from 'vitest';

import type { SyncNotice } from '@/domain/sync/status';

import {
  links,
  money,
  removed,
  trashed,
} from '../../../db/__tests__/helpers/attachment-saves-rows';
import type { Device, World } from '../../../db/__tests__/helpers/sync-devices';
import {
  attachmentDevice,
  type DeviceWith,
  type Editor,
  type Made,
  OWNER,
} from './attachment-seed';
import { openMoreOptions, row, section } from './attachment-section';
import { openApp, type OpenOptions, SLOW } from './sync-screen';

export * from './attachment-section';
export * from './attachment-seed';

const PATHS: Record<Editor, string> = {
  entry: '/entries/e1',
  transfer: '/entries/g1-out',
  taxPayment: '/entries/tax-1',
  newEntry: '/entries/new',
};

/** The names of the stored rows that `editor` lists; a Transfer lists those of both halves. */
async function listedOn(device: Device, editor: Editor) {
  if (editor === 'newEntry') return [];
  const owners = editor === 'transfer' ? [OWNER.transfer, 'g1-in'] : [OWNER[editor]];
  return (await links(device)).flatMap((line) => {
    const owner = owners.find((id) => line.startsWith(`${id} `));
    return owner ? [line.slice(owner.length + 1)] : [];
  });
}

export type ScreenOptions = OpenOptions &
  DeviceWith & {
    /** In place of the editor's own path. */
    readonly path?: string;
    /** False: this editor is expected to have no section "Attachments". */
    readonly section?: boolean;
  };

/** What a Device made before still takes. */
const FOR_THE_SCREEN = ['notices', 'before', 'from', 'unread', 'path', 'section'];

/**
 * Opens `editor` with More options open, the heading of the section there and a row for each file
 * that the Device stores for it; `reload` waits for the same. It does not wait for "Add
 * attachment". Give a `World`, or a Device made before: that one takes no `stored`, `more` or
 * Device options. Behind it in history is `/entries`, unless `from` says otherwise.
 */
export async function openAttachments(
  on: World | Made,
  editor: Editor,
  options: ScreenOptions = {},
) {
  const {
    notices,
    before,
    from = '/entries',
    unread,
    path = PATHS[editor],
    section: expected = true,
  } = options;
  const forDevice = Object.fromEntries(
    Object.entries(options).filter(([key]) => !FOR_THE_SCREEN.includes(key)),
  ) as DeviceWith;
  if (!('end' in on) && Object.keys(forDevice).length > 0) {
    const names = Object.keys(forDevice).join(', ');
    throw new Error(`${names}: give this to attachmentDevice, the Device is made already (test)`);
  }
  const made = 'end' in on ? await attachmentDevice(on, editor, forDevice) : on;
  const { device, drive } = made;
  const user = userEvent.setup({ applyAccept: false });
  const app = await openApp(device, path, {
    from,
    ...(notices && { notices }),
    ...(before && { before }),
    ...(unread !== undefined && { unread }),
  });

  async function ready() {
    if (!expected) {
      await user.click(await screen.findByRole('button', { name: /More options/ }, SLOW));
      return;
    }
    await openMoreOptions(user);
    const names = await listedOn(device, editor);
    await waitFor(() => {
      section();
      for (const name of names) row(name);
    }, SLOW);
  }
  await ready();

  return {
    calls: app.calls,
    arrive: (notice: SyncNotice) => {
      app.arrive(notice);
    },
    /** The first status arrives, for `unread`. */
    statusArrives: () => {
      app.read();
    },
    get router() {
      return app.router;
    },
    device,
    drive,
    user,
    /** What is stored, in the short lines of `attachment-saves-rows.ts`. */
    read: async () => ({
      entries: await money(device),
      links: await links(device),
      removed: await removed(device),
      trashed: trashed(drive),
    }),
    /** Reload on the same path, which must still show an editor, and wait as at opening. */
    async reload() {
      await app.reload();
      await ready();
    },
    /** As the browser says it; the login and the fake Drive for Attachments lose the net too. */
    goOffline() {
      device.login.goOffline();
      drive.goOffline();
      act(() => {
        vi.spyOn(window.navigator, 'onLine', 'get').mockReturnValue(false);
        window.dispatchEvent(new Event('offline'));
      });
    },
    goOnline() {
      drive.goOnline();
      act(() => {
        vi.spyOn(window.navigator, 'onLine', 'get').mockReturnValue(true);
        device.login.goOnline();
        window.dispatchEvent(new Event('online'));
      });
    },
    /** A toast, banner or reason, wherever it stands; some stand more than once. */
    told: (text: string) => screen.findAllByText(text, {}, SLOW),
  };
}

export type AttachmentScreen = Awaited<ReturnType<typeof openAttachments>>;

/** For `afterEach`: the browser is online again and every Device is closed. */
export function endAttachments(world: World) {
  vi.restoreAllMocks();
  act(() => {
    onlineManager.setOnline(true);
  });
  world.end();
}
