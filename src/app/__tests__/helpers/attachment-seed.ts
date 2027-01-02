/**
 * What an editor with Attachments opens: its stored rows, their files in the fake Drive, and the
 * Device of the Sync harness that holds them. `attachment-screen.ts` gives these on.
 */
import type { Statement } from '@/db';
import { entrySeed, testTransfer } from '@/db/testing';
import type { FakeAttachmentDrive } from '@/db/testing/fake-attachment-drive';
import { type CategoryId, DEFAULT_ACCOUNT_ID, type EntryId, type UtcMillis } from '@/domain';

import { groceries, SAVINGS, seedOf } from '../../../db/__tests__/helpers/attachment-saves-rows';
import { storedAttachment } from '../../../db/__tests__/helpers/attachments';
import type { Device, DeviceOptions, World } from '../../../db/__tests__/helpers/sync-devices';
import { uploadDevice } from '../../../db/__tests__/helpers/sync-uploads';
import { createEntryStatement } from '../../../db/repositories/entries-repository';
import { ONBOARDED } from './render-app';
import { taxSeed } from './tax-entry-seed';
import { q3 } from './tax-filing-screen';
import { account } from './tax-payment';
import { payment } from './tax-payment-editor';

export type Editor = 'entry' | 'transfer' | 'taxPayment' | 'newEntry';

/** The stored Entry that a stored Attachment belongs to, unless it names another. */
export const OWNER: Record<Editor, string> = {
  entry: 'e1',
  transfer: 'g1-out',
  taxPayment: 'tax-1',
  newEntry: 'e1',
};

export interface StoredFile {
  readonly name: string;
  /** The id of the row. Default: `at-1`, `at-2`, by the place in `stored`. */
  readonly id?: string;
  /** Default `application/pdf`. */
  readonly mediaType?: string;
  /** Default 2048, as the row says. The file in Drive is a few bytes. */
  readonly size?: number;
  readonly entryId?: string;
  /** False: only the row is stored. Default: the file is in the fake Drive too. */
  readonly inDrive?: boolean;
}

/** The id in Drive of the file of the stored row `rowId`. */
export const driveIdOf = (rowId: string) => `drive-${rowId}`;

function rowsOf(editor: Editor, stored: readonly StoredFile[]) {
  const named = stored.map((file, index) => ({ file, id: file.id ?? `at-${String(index + 1)}` }));
  const ids = named.map(({ id }) => id);
  const twice = ids.find((id, index) => ids.indexOf(id) !== index);
  if (twice !== undefined) throw new Error(`two stored files have the id "${twice}" (test)`);
  return named.map(({ file, id }, index) => ({
    id,
    entryId: (file.entryId ?? OWNER[editor]) as EntryId,
    driveFileId: driveIdOf(id),
    fileName: file.name,
    mediaType: file.mediaType ?? 'application/pdf',
    size: file.size ?? 2048,
    createdAt: (1000 + index) as UtcMillis,
    updatedAt: (1000 + index) as UtcMillis,
  }));
}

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
  const rows = rowsOf(editor, stored);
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
