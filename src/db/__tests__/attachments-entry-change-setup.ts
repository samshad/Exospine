/**
 * The receipt on the Entry `e1` that changes, and a second Entry `other` with its own PDF that no
 * action may touch (M5.5 build plan §2).
 */
import { type CivilDate, type Entry, type EntryId, type MinorUnits, utcMillis } from '@/domain';
import { expect } from 'vitest';

import type { DbClient, Statement } from '../client/db-client';
import { listAttachments } from '../repositories/attachments-repository';
import { createEntryStatement, getEntry } from '../repositories/entries-repository';
import { testEntry } from '../testing/entry-fixture';
import { openBinDatabase, writeBin } from '../testing/bin-fixture';
import { createMemoryClient } from '../testing/memory-client';
import { attachmentRows, storedAttachment } from './helpers/attachments';

export const OTHER_ENTRY: Entry = testEntry({
  id: 'other' as EntryId,
  amount: 777 as MinorUnits,
  occurredOn: '2026-11-03' as CivilDate,
  title: 'Other',
  updatedAt: utcMillis(2000),
});

export const receiptOn = (entryId: string, id = 'at1', fileName = 'receipt.jpg'): Statement =>
  storedAttachment({
    id,
    entryId: entryId as EntryId,
    driveFileId: `drive-file-${id}`,
    fileName,
  });

export const bystander = (): Statement[] => [
  createEntryStatement(OTHER_ENTRY),
  receiptOn('other', 'at-other', 'other.pdf'),
];

/** A started database with `statements` and the bystander, and its storage to look into. */
export async function openWith(statements: readonly Statement[]) {
  const client = await createMemoryClient();
  const database = await openBinDatabase(() => Promise.resolve(client));
  await writeBin(database, [...statements, ...bystander()]);
  return { database, client };
}

/** The file names listed on an Entry; with a group, on both halves of the Transfer. */
export const namesOn = async (
  client: DbClient,
  entryId: string,
  transferGroup: string | null = null,
) =>
  (await listAttachments(client, { entryId: entryId as EntryId, transferGroup })).map(
    (attachment) => attachment.fileName,
  );

/** Amount, date and Account as stored; null when the Entry is not stored. */
export async function moneyOf(client: DbClient, id: string) {
  const entry = await getEntry(client, id as EntryId);
  return entry === null ? null : [entry.amount, entry.occurredOn, entry.accountId];
}

const otherRow = (client: DbClient) => client.query("SELECT * FROM entries WHERE id = 'other'");

/** Takes the stored Attachments and the bystander now; the returned check says both are the same. */
export async function watchRows(client: DbClient) {
  const rows = await attachmentRows(client);
  const other = await otherRow(client);
  return async () => {
    expect(await attachmentRows(client)).toEqual(rows);
    expect(await otherRow(client)).toEqual(other);
    expect(await namesOn(client, 'other')).toEqual(['other.pdf']);
  };
}
