/** Two stored Entries with a receipt, and uploads in every unfinished and finished state. */
import { expect } from 'vitest';

import type { Statement } from '../client/db-client';
import type { FakeAttachmentDrive } from '../testing/fake-attachment-drive';
import type { AttachmentUploads } from '../sync/attachment-uploads';
import { storedAttachment } from './helpers/attachments';
import { type Device, tick } from './helpers/sync-devices';
import { paid } from './helpers/sync-replace-checks';
import { picked } from './helpers/sync-uploads';

/** `old` (12.00) has a receipt row; `mine` (7.25) has none. Both from Cash on 2026-12-12. */
export const RECEIPT: Statement = storedAttachment({ entryId: 'old' as never });
export const SEED: Statement[] = [paid('old'), paid('mine'), RECEIPT];

export const OLD = 'old 1200 default 2026-12-12';
export const MINE = 'mine 725 default 2026-12-12';
export const RENT = 'rent 1100 default 2026-12-12';

/** RECEIPT as id, Entry, Drive file and size. */
export const KEPT = 'at1 old drive-file-0001 2048';

export const MONEY_SQL = 'SELECT id, amount, account_id, occurred_on FROM entries ORDER BY id';

export const moneyLines = (rows: readonly Record<string, unknown>[]) =>
  rows.map((row) => [row.id, row.amount, row.account_id, row.occurred_on].join(' '));

export const money = async (device: Device) => moneyLines(await device.query(MONEY_SQL));

export const receiptRows = (device: Device) =>
  device.query('SELECT * FROM entry_attachments ORDER BY id');

export const receiptLines = (rows: readonly Record<string, unknown>[]) =>
  rows.map((row) => [row.id, row.entry_id, row.drive_file_id, row.size].join(' '));

/** Real time, past the 2 s after which an upload that no editor holds is discarded. */
export const PAST_THE_LEASE = 2600;

/** Long enough for an upload to reach the fake, which answers within a few milliseconds. */
export const LONG_ENOUGH = 500;

export const FIRST = ['done.png', 'sending.png', 'second.png', 'waiting.png'];

export const names = (store: AttachmentUploads) => store.getUploads().map((one) => one.name);

export const states = (store: AttachmentUploads) =>
  store.getUploads().map((one) => `${one.name} ${one.state.kind}${one.cutOff ? ' cutOff' : ''}`);

export const sends = (drive: FakeAttachmentDrive) =>
  drive.calls.filter((call) => call === 'upload').length;

export const fileNames = (drive: FakeAttachmentDrive) => drive.files().map((file) => file.name);

export async function until(truth: () => boolean, what: () => string) {
  for (let turn = 0; turn < 500; turn += 1) {
    if (truth()) return;
    await tick();
  }
  throw new Error(what());
}

export const untilStates = (store: AttachmentUploads, wanted: readonly string[]) =>
  until(
    () => JSON.stringify(states(store)) === JSON.stringify(wanted),
    () => `The uploads were ${JSON.stringify(states(store))}`,
  );

/** Adds and holds, as an open editor does. */
export function addHeld(store: AttachmentUploads, ...files: string[]) {
  const added = store.add(files.map((name) => picked(name)));
  const letGo = store.hold(added.map((one) => one.id));
  return { ids: added.map((one) => one.id), letGo };
}

/** One file done, two sending (the most at a time), one waiting. */
export async function fourUploads(store: AttachmentUploads, drive: FakeAttachmentDrive) {
  const done = addHeld(store, 'done.png');
  await untilStates(store, ['done.png done']);
  const release = drive.hold('upload');
  const rest = addHeld(store, ...FIRST.slice(1));
  await untilStates(store, [
    'done.png done',
    'sending.png sending',
    'second.png sending',
    'waiting.png waiting',
  ]);
  await until(
    () => sends(drive) === 3,
    () => `${String(sends(drive))} sends`,
  );
  expect(fileNames(drive)).toEqual(['done.png']);
  return {
    release,
    ids: [...done.ids, ...rest.ids],
    letGo: () => {
      done.letGo();
      rest.letGo();
    },
  };
}
