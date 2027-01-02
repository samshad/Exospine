/**
 * Set-up for the Attachment statement tests: a started, migrated in-memory database that already
 * holds another Entry with its own receipt, which no action here may touch.
 */
import {
  type AccountId,
  type Attachment,
  type CivilDate,
  DEFAULT_ACCOUNT_ID,
  type Entry,
  type EntryId,
  type MinorUnits,
  utcMillis,
} from '@/domain';
import { afterEach, expect } from 'vitest';

import type { DbClient, Statement } from '../client/db-client';
import {
  linkAttachmentStatement,
  stampEntryStatement,
  unlinkAttachmentStatements,
} from '../repositories/attachments-repository';
import { createEntryStatement } from '../repositories/entries-repository';
import type { Database } from '../startup/start-database';
import { accountStatement, testAccount } from '../testing/account-fixture';
import { binEntry, openBinDatabase } from '../testing/bin-fixture';
import { testTransfer } from '../testing/entry-fixture';
import { createMemoryClient } from '../testing/memory-client';
import { attachmentRows, entryRows, storedAttachment } from './helpers/attachments';

const open: Database[] = [];
afterEach(() => {
  for (const database of open.splice(0)) database.tracker.stop();
});

export const eid = (id: string) => id as EntryId;

const otherEntry = binEntry('other', {
  amount: 555 as MinorUnits,
  occurredOn: '2026-11-03' as CivilDate,
});

export async function openWith(...seeds: Statement[]): Promise<DbClient> {
  const client = await createMemoryClient();
  open.push(await openBinDatabase(() => Promise.resolve(client)));
  await client.transaction([
    createEntryStatement(otherEntry),
    storedAttachment({ id: 'at-other', entryId: eid('other') }),
    ...seeds,
  ]);
  return client;
}

export const entry = (id: string, over: Partial<Entry> = {}) =>
  createEntryStatement(binEntry(id, over));

const SAVINGS = 'savings' as AccountId;

export const savings = (isClosed: boolean) =>
  accountStatement(testAccount({ id: SAVINGS, name: 'Savings', isClosed }));

/** The Transfer `t-out` to `t-in` between "Cash" and "Savings"; `from` says which pays. */
export function transfer(from: 'cash' | 'savings', isClosed: boolean): Statement[] {
  const [payer, payee] =
    from === 'cash' ? [DEFAULT_ACCOUNT_ID, SAVINGS] : [SAVINGS, DEFAULT_ACCOUNT_ID];
  return [
    savings(isClosed),
    ...testTransfer('t', payer, payee, { updatedAt: utcMillis(2000) }).map(createEntryStatement),
  ];
}

/** `count` rows already stored on one Entry. */
export const held = (entryId: string, count: number): Statement[] =>
  Array.from({ length: count }, (_, i) =>
    storedAttachment({ id: `${entryId}-held-${String(i)}`, entryId: eid(entryId) }),
  );

export const link = (client: DbClient, attachment: Attachment) =>
  client.transaction([linkAttachmentStatement(attachment)]);

export const unlink = (client: DbClient, id: string, stamp: number) =>
  client.transaction(unlinkAttachmentStatements(id, utcMillis(stamp)));

/** The late link: the row and, right after it, the Entry's new stamp. */
export const lateLinkStatements = (attachment: Attachment, now: number): Statement[] => [
  linkAttachmentStatement(attachment),
  stampEntryStatement(attachment.entryId, utcMillis(now)),
];

export const saved = async (client: DbClient) => ({
  entries: await entryRows(client),
  attachments: await attachmentRows(client),
});

/** The other Entry and its receipt are what they were when the database was opened. */
export async function expectOtherUntouched(client: DbClient) {
  const now = await saved(client);
  expect(now.entries.find((row) => row.id === 'other')).toMatchObject({
    amount: 555,
    account_id: DEFAULT_ACCOUNT_ID,
    occurred_on: '2026-11-03',
    updated_at: 2000,
  });
  expect(now.attachments.find((row) => row.id === 'at-other')).toMatchObject({
    entry_id: 'other',
    file_name: 'receipt.jpg',
    updated_at: 1000,
  });
}
