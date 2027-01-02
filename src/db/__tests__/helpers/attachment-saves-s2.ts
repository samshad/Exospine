/** $45.00 from Cash to Savings, and what is shown and kept after a save with Attachments. */
import { waitFor } from '@testing-library/react';
import { expect } from 'vitest';

import {
  type CurrencyCode,
  DEFAULT_ACCOUNT_ID,
  type Entry,
  type EntryId,
  minorUnits,
  newTransfer,
  utcMillis,
} from '@/domain';

import { listAttachments } from '../../repositories/attachments-repository';
import { testAccount } from '../../testing/account-fixture';
import type { Saves } from './attachment-saves';
import { SAVINGS, trashed } from './attachment-saves-rows';
import { storedAttachment } from './attachments';
import type { Device } from './sync-devices';
import { storeOf } from './sync-uploads';

export const CASH = testAccount({ id: DEFAULT_ACCOUNT_ID });
export const TO_SAVINGS = testAccount({ id: SAVINGS, name: 'Savings' });

/** How `money` writes the two halves, e1 out of Cash and e2 into Savings. */
export const halvesAt = (cents: number) => [
  `e1 posted ${String(cents)} outflow default 2026-12-05 g1`,
  `e2 posted ${String(cents)} inflow sav 2026-12-05 g1`,
];

export function transferHalves(cents = 4500): [Entry, Entry] {
  const amount = minorUnits(cents);
  if (!amount.ok) throw new Error('fixture');
  const made = newTransfer({
    id: 'e1' as EntryId,
    pairId: 'e2' as EntryId,
    group: 'g1',
    from: CASH,
    to: TO_SAVINGS,
    amount: { amount: amount.value, currency: 'CAD' as CurrencyCode },
    occurredOn: '2026-12-05' as Entry['occurredOn'],
    timeOfDay: null,
    title: 'Top up',
    note: '',
    books: [],
    viewedBook: undefined,
    now: utcMillis(2000),
  });
  if (!made.ok) throw new Error('fixture');
  return [made.value[0], made.value[1]];
}

/** A stored receipt `<name>.pdf` with the id `at-<name>`. */
export const oldReceipt = (name: string, entryId = 'e1') =>
  storedAttachment({
    id: `at-${name}`,
    entryId: entryId as EntryId,
    driveFileId: `drive-file-${name}`,
    fileName: `${name}.pdf`,
  });

/** The file names that an Entry, or either half of its Transfer, shows. */
export const shown = async (device: Device, entryId: string, transferGroup: string | null) =>
  (
    await listAttachments(device.database.client, {
      entryId: entryId as EntryId,
      transferGroup,
    })
  )
    .map((one) => one.fileName)
    .sort();

/** Picks a file, either finished or with its upload held in Drive until `release`. */
export async function pickPhoto(app: Saves, finished: boolean) {
  const release = finished ? () => undefined : app.drive.hold('upload');
  const picked = app.pick('a.png');
  await waitFor(() => {
    expect(app.stateOf(picked.id)).toBe(finished ? 'done' : 'sending');
  });
  return { ...picked, release };
}

/**
 * A save was refused for good: the upload is free on the form again, and once the editor is left
 * no file `a.png` stays outside the trash.
 */
export async function expectBackOnFormThenDropped(
  app: Saves,
  photo: Awaited<ReturnType<typeof pickPhoto>>,
) {
  const store = storeOf(app.device);
  await waitFor(() => {
    const upload = store.getUploads().find((one) => one.id === photo.id);
    expect(upload?.owner.kind).toBe('editor');
  });
  photo.leave();
  photo.release();
  await app.settled();
  await waitFor(() => {
    const files = app.drive.files().filter((file) => file.name === 'a.png');
    expect(trashed(app.drive).filter((name) => name === 'a.png')).toHaveLength(files.length);
  });
}
