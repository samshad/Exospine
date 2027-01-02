/** What is stored on a Device of `openSaves`, in short lines, and the rows that are always there. */
import {
  type AccountId,
  type CivilDate,
  type Entry,
  type EntryId,
  type MinorUnits,
  utcMillis,
} from '@/domain';

import type { Statement } from '../../client/db-client';
import { createAccountStatements } from '../../repositories/accounts-repository';
import { createEntryStatement } from '../../repositories/entries-repository';
import { binAccount } from '../../testing/bin-fixture';
import { testEntry } from '../../testing/entry-fixture';
import type { FakeAttachmentDrive } from '../../testing/fake-attachment-drive';
import { attachmentMarkers, storedAttachment } from './attachments';
import { attachmentsOn, entriesOn } from './sync-attachments';
import type { Device } from './sync-devices';

export const SAVINGS = 'sav' as AccountId;

/** The Entry of every example in the plan: $45.00 out of Cash on 2026-12-05. */
export const groceries = (over: Partial<Entry> = {}): Entry =>
  testEntry({
    id: 'e1' as EntryId,
    title: 'Groceries',
    amount: 4500 as MinorUnits,
    occurredOn: '2026-12-05' as CivilDate,
    categoryId: null,
    updatedAt: utcMillis(2000),
    ...over,
  });

/** How `money` writes `groceries()`. */
export const GROCERIES = 'e1 posted 4500 outflow default 2026-12-05 -';

/** How `money` writes the neighbour that is always there, and which no save here may touch. */
export const NEIGHBOUR = 'other posted 777 outflow default 2026-11-03 -';
/** How `links` writes the neighbour's own receipt. */
export const NEIGHBOUR_LINK = 'other other.pdf';

export const seedOf = (more: readonly Statement[]): Statement[] => [
  ...createAccountStatements(binAccount(SAVINGS), null, utcMillis(1000)),
  createEntryStatement(
    groceries({
      id: 'other' as EntryId,
      title: 'Other',
      amount: 777 as MinorUnits,
      occurredOn: '2026-11-03' as CivilDate,
    }),
  ),
  storedAttachment({
    id: 'at-other',
    entryId: 'other' as EntryId,
    driveFileId: 'drive-file-other',
    fileName: 'other.pdf',
  }),
  ...more,
];

/** Every stored Entry: "id status amount direction account date transfer-group". */
export const money = async (device: Device) =>
  (await entriesOn(device)).map((row) =>
    [
      row.id,
      row.status,
      row.amount,
      row.direction,
      row.account_id,
      row.occurred_on,
      row.transfer_group ?? '-',
    ].join(' '),
  );

/** Every stored Attachment: "entry-id file-name", sorted. */
export const links = async (device: Device) =>
  (await attachmentsOn(device))
    .map((row) => `${String(row.entry_id)} ${String(row.file_name)}`)
    .sort();

/** The ids of the Attachments that have a Delete Marker. */
export const removed = async (device: Device) =>
  (await attachmentMarkers(device.database.client as Parameters<typeof attachmentMarkers>[0])).map(
    (row) => String(row.row_id),
  );

export const trashed = (drive: FakeAttachmentDrive) =>
  drive.trashedFiles().map((file) => file.name);

/**
 * Writes down in which order the rows land, whatever sends them: "entry e1" for an insert,
 * "entry e1 again" for an update, "link <file name>" for an Attachment.
 */
export async function watchOrder(device: Device) {
  const { client } = device.database;
  await client.query('CREATE TABLE write_log (n INTEGER PRIMARY KEY, what TEXT)');
  const log = (name: string, on: string, what: string) =>
    client.query(
      `CREATE TRIGGER ${name} AFTER ${on} BEGIN INSERT INTO write_log (what) VALUES (${what}); END`,
    );
  await log('log_new', 'INSERT ON entries', `'entry ' || NEW.id`);
  await log('log_edit', 'UPDATE ON entries', `'entry ' || NEW.id || ' again'`);
  await log('log_link', 'INSERT ON entry_attachments', `'link ' || NEW.file_name`);
  return async () =>
    (await client.query<{ what: string }>('SELECT what FROM write_log ORDER BY n')).map(
      ({ what }) => what,
    );
}
