// @vitest-environment node
import { type AccountId, type Attachment, type UtcMillis } from '@/domain';
import { describe, expect, it } from 'vitest';

import type { Statement } from '../client/db-client';
import { linkAttachmentStatement } from '../repositories/attachments-repository';
import {
  eid,
  entry,
  expectOtherUntouched,
  held,
  link,
  openWith,
  saved,
  savings,
  transfer,
} from './attachments-repository-setup';
import { attachmentRows, storedAttachment, testAttachment } from './helpers/attachments';

const receipt = testAttachment({
  id: 'new',
  driveFileId: 'drive-file-0099',
  fileName: 'Hydro bill.pdf',
  mediaType: 'application/pdf',
  size: 4321,
  createdAt: 7000 as UtcMillis,
  updatedAt: 8000 as UtcMillis,
});
const on = (entryId: string): Attachment => ({ ...receipt, entryId: eid(entryId) });
const STORED = {
  id: 'new',
  entry_id: 'e1',
  drive_file_id: 'drive-file-0099',
  file_name: 'Hydro bill.pdf',
  media_type: 'application/pdf',
  size: 4321,
  created_at: 7000,
  updated_at: 8000,
};
const added = async (client: Parameters<typeof attachmentRows>[0]) =>
  (await attachmentRows(client)).filter((row) => row.id === 'new');

const marker: Statement = {
  sql: `INSERT INTO delete_markers (id, table_name, row_id, deleted_at, created_at, updated_at)
    VALUES ('m-new', 'entry_attachments', 'new', 500, 500, 500)`,
};

interface Case {
  readonly name: string;
  readonly attachment: Attachment;
  readonly blocked: Statement[];
  readonly free: Statement[];
}

const cases: Case[] = [
  { name: 'the Entry is not stored', attachment: on('e1'), blocked: [], free: [entry('e1')] },
  {
    name: 'its Account is closed',
    attachment: on('e1'),
    blocked: [savings(true), entry('e1', { accountId: 'savings' as AccountId })],
    free: [savings(false), entry('e1', { accountId: 'savings' as AccountId })],
  },
  {
    name: 'the Account the Transfer goes to is closed, added on the From half',
    attachment: on('t-out'),
    blocked: transfer('cash', true),
    free: transfer('cash', false),
  },
  {
    name: 'the Account the Transfer comes from is closed, added on the To half',
    attachment: on('t-in'),
    blocked: transfer('savings', true),
    free: transfer('savings', false),
  },
  {
    name: 'the Entry holds 50',
    attachment: on('e1'),
    blocked: [entry('e1'), ...held('e1', 50)],
    free: [entry('e1'), ...held('e1', 49)],
  },
  {
    name: 'the halves hold 50 together, added on the From half',
    attachment: on('t-out'),
    blocked: [...transfer('cash', false), ...held('t-out', 25), ...held('t-in', 25)],
    free: [...transfer('cash', false), ...held('t-out', 25), ...held('t-in', 24)],
  },
  {
    name: 'the halves hold 50 together, added on the To half',
    attachment: on('t-in'),
    blocked: [...transfer('cash', false), ...held('t-out', 25), ...held('t-in', 25)],
    free: [...transfer('cash', false), ...held('t-out', 24), ...held('t-in', 25)],
  },
  {
    name: 'a row with this id is there',
    attachment: on('e1'),
    blocked: [entry('e1'), storedAttachment({ id: 'new', fileName: 'old.pdf' })],
    free: [entry('e1')],
  },
  {
    name: 'this id was removed before (a Delete Marker)',
    attachment: on('e1'),
    blocked: [entry('e1'), marker],
    free: [entry('e1')],
  },
];

describe('adding a receipt to an Entry', () => {
  it('stores every field as given and leaves the money as it was', async () => {
    const client = await openWith(entry('e1'));
    const before = await saved(client);
    await link(client, receipt);
    expect(await added(client)).toEqual([STORED]);
    expect((await saved(client)).entries).toEqual(before.entries);
    await expectOtherUntouched(client);
  });

  it.each(cases)('adds nothing when $name', async ({ attachment, blocked }) => {
    const client = await openWith(...blocked);
    const before = await saved(client);
    await link(client, attachment);
    expect(await saved(client)).toEqual(before);
    await expectOtherUntouched(client);
  });

  it.each(cases)('still adds when it is not so that $name', async ({ attachment, free }) => {
    const client = await openWith(...free);
    const before = await saved(client);
    await link(client, attachment);
    expect(await added(client)).toEqual([{ ...STORED, entry_id: attachment.entryId }]);
    expect((await saved(client)).attachments).toHaveLength(before.attachments.length + 1);
    expect((await saved(client)).entries).toEqual(before.entries);
    await expectOtherUntouched(client);
  });

  it('sent twice in one save adds one row', async () => {
    const client = await openWith(entry('e1'));
    const before = await saved(client);
    await client.transaction([linkAttachmentStatement(receipt), linkAttachmentStatement(receipt)]);
    expect((await saved(client)).entries).toEqual(before.entries);
    expect(await added(client)).toEqual([STORED]);
    expect((await saved(client)).attachments.map((row) => row.id)).toEqual(['at-other', 'new']);
    await expectOtherUntouched(client);
  });

  it('sent again in a second save adds one row', async () => {
    const client = await openWith(entry('e1'));
    const before = await saved(client);
    await link(client, receipt);
    await link(client, receipt);
    expect((await saved(client)).entries).toEqual(before.entries);
    expect(await added(client)).toEqual([STORED]);
    expect((await saved(client)).attachments.map((row) => row.id)).toEqual(['at-other', 'new']);
    await expectOtherUntouched(client);
  });
});
