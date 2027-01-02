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
 *   const app = await openAttachments(made, 'entry');
 *   const second = await uploadDevice(world, {}, made.drive);   // joins; same fake Drive
 */
import { onlineManager } from '@tanstack/react-query';
import { act, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { vi } from 'vitest';

import type { Statement } from '@/db';
import { entrySeed, testTransfer } from '@/db/testing';
import type { FakeAttachmentDrive } from '@/db/testing/fake-attachment-drive';
import { type CategoryId, DEFAULT_ACCOUNT_ID, type EntryId, type UtcMillis } from '@/domain';
import type { SyncNotice } from '@/domain/sync/status';

import {
  groceries,
  links,
  money,
  removed,
  SAVINGS,
  seedOf,
  trashed,
} from '../../../db/__tests__/helpers/attachment-saves-rows';
import { storedAttachment } from '../../../db/__tests__/helpers/attachments';
import type { Device, DeviceOptions, World } from '../../../db/__tests__/helpers/sync-devices';
import { uploadDevice } from '../../../db/__tests__/helpers/sync-uploads';
import { createEntryStatement } from '../../../db/repositories/entries-repository';
import { addButton, openMoreOptions, row, section } from './attachment-section';
import { ONBOARDED } from './render-app';
import { openApp, type OpenOptions, SLOW } from './sync-screen';
import { taxSeed } from './tax-entry-seed';
import { q3 } from './tax-filing-screen';
import { account } from './tax-payment';
import { payment } from './tax-payment-editor';

export * from './attachment-section';

export type Editor = 'entry' | 'transfer' | 'taxPayment' | 'newEntry';

/** The stored Entry that a stored Attachment belongs to, unless it names another. */
export const OWNER: Record<Editor, string> = {
  entry: 'e1',
  transfer: 'g1-out',
  taxPayment: 'tax-1',
  newEntry: 'e1',
};

const PATHS: Record<Editor, string> = {
  entry: '/entries/e1',
  transfer: '/entries/g1-out',
  taxPayment: '/entries/tax-1',
  newEntry: '/entries/new',
};

export interface StoredFile {
  readonly name: string;
  /** Default `application/pdf`. */
  readonly mediaType?: string;
  /** Default 2048, as the row says. The file in Drive is a few bytes. */
  readonly size?: number;
  readonly entryId?: string;
  /** False: only the row is stored. Default: the file is in the fake Drive too. */
  readonly inDrive?: boolean;
}

/** The ids of the stored row `name`, and of its file in Drive. */
export const rowIdOf = (name: string) => `at-${name}`;
export const driveIdOf = (name: string) => `drive-file-${name.replace(/[^A-Za-z0-9_-]/g, '-')}`;

/**
 * `entry`, `newEntry`: the $45.00 "Groceries" `e1`, beside `other` with `other.pdf`. `transfer`:
 * those too, and $45.00 from Cash to Savings (`g1-out`, `g1-in`). `taxPayment`: Tax on and `tax-1`.
 */
function seedFor(editor: Editor): Statement[] {
  if (editor === 'taxPayment') {
    const seed = taxSeed(q3(), account('second', 'Savings'), ...entrySeed([payment()]));
    // A Device of the harness has the onboarded rows itself.
    return seed.slice(ONBOARDED.length);
  }
  const halves =
    editor === 'transfer'
      ? testTransfer('g1', DEFAULT_ACCOUNT_ID, SAVINGS, {
          amount: groceries().amount,
          occurredOn: groceries().occurredOn,
        }).map(createEntryStatement)
      : [];
  // A Standard Entry without a Category cannot be saved in the editor.
  const entry = groceries({ categoryId: 'cat-groceries' as CategoryId });
  return seedOf([createEntryStatement(entry), ...halves]);
}

export interface DeviceWith extends Omit<DeviceOptions, 'seed' | 'attachmentDrive'> {
  readonly stored?: readonly StoredFile[];
  /** Saved after the editor's own rows. */
  readonly more?: readonly Statement[];
}

export interface Made {
  readonly device: Device;
  readonly drive: FakeAttachmentDrive;
}

/**
 * A Device that holds what `editor` opens. Stored files are listed in the order given. Putting one
 * into the fake Drive is an `upload` in `drive.calls`.
 */
export async function attachmentDevice(
  world: World,
  editor: Editor,
  { stored = [], more = [], ...options }: DeviceWith = {},
): Promise<Made> {
  const rows = stored.map((file, index) => ({
    id: rowIdOf(file.name),
    entryId: (file.entryId ?? OWNER[editor]) as EntryId,
    driveFileId: driveIdOf(file.name),
    fileName: file.name,
    mediaType: file.mediaType ?? 'application/pdf',
    size: file.size ?? 2048,
    createdAt: (1000 + index) as UtcMillis,
    updatedAt: (1000 + index) as UtcMillis,
  }));
  const made = await uploadDevice(world, {
    ...options,
    seed: [...seedFor(editor), ...more, ...rows.map(storedAttachment)],
  });
  for (const [index, file] of rows.entries()) {
    if (stored[index]?.inDrive === false) continue;
    const blob = new Blob(['stored'], { type: file.mediaType });
    const result = await made.drive.upload(
      { ...file, name: file.fileName, blob },
      () => undefined,
      new AbortController().signal,
    );
    if (!result.ok) throw new Error(`${file.fileName} is not in the fake Drive (test)`);
  }
  return made;
}

export type ScreenOptions = OpenOptions &
  DeviceWith & {
    /** In place of the editor's own path. */
    readonly path?: string;
  };

/**
 * Opens `editor` with More options open and its stored list read. Behind it in history is
 * `/entries`, unless `from` says otherwise. Give a `World`, or a Device made before: then `stored`
 * only says which rows to wait for, and `more` and the Device options count no more.
 */
export async function openAttachments(
  on: World | Made,
  editor: Editor,
  options: ScreenOptions = {},
) {
  const { notices, before, from = '/entries', unread, path = PATHS[editor], ...rest } = options;
  const made = 'end' in on ? await attachmentDevice(on, editor, rest) : on;
  const { device, drive } = made;
  const user = userEvent.setup({ applyAccept: false });
  const app = await openApp(device, path, {
    from,
    ...(notices && { notices }),
    ...(before && { before }),
    ...(unread !== undefined && { unread }),
  });

  const listed = (options.stored ?? []).filter(
    (file) => editor !== 'newEntry' && (file.entryId ?? OWNER[editor]) === OWNER[editor],
  );
  await openMoreOptions(user);
  await waitFor(() => {
    section();
    for (const file of listed) row(file.name);
    if (listed.length === 0 && !addButton()) throw new Error('no "Add attachment" yet (test)');
  }, SLOW);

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
    /** Reload on the same path, which must still show an editor. */
    async reload() {
      await app.reload();
      await openMoreOptions(user);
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
