// @vitest-environment node
import { type AccountId, utcMillis, type UtcMillis } from '@/domain';
import { describe, expect, it } from 'vitest';

import type { DbClient, Statement } from '../client/db-client';
import { unlinkAttachmentStatements } from '../repositories/attachments-repository';
import {
  eid,
  entry,
  expectOtherUntouched,
  link,
  openWith,
  saved,
  savings,
  transfer,
  unlink,
} from './attachments-repository-setup';
import { attachmentMarkers, storedAttachment, testAttachment } from './helpers/attachments';

const one = [entry('e1'), storedAttachment(), storedAttachment({ id: 'stays' })];
const leftOnE1 = async (client: DbClient) =>
  (await saved(client)).attachments.filter((row) => row.entry_id !== 'other').map((row) => row.id);

describe('removing a receipt', () => {
  it.each([
    { name: 'a newer time', rowStamp: 1000, given: 9000 },
    { name: 'a time older than the row', rowStamp: 5000, given: 100 },
    { name: 'the time of the row', rowStamp: 5000, given: 5000 },
  ])(
    'takes the row and leaves one marker stamped above it, sent with $name',
    async ({ rowStamp, given }) => {
      const client = await openWith(
        entry('e1'),
        storedAttachment({ updatedAt: rowStamp as UtcMillis }),
        storedAttachment({ id: 'stays' }),
      );
      const before = await saved(client);
      await unlink(client, 'at1', given);
      expect(await leftOnE1(client)).toEqual(['stays']);
      const markers = await attachmentMarkers(client);
      expect(markers.map((row) => row.row_id)).toEqual(['at1']);
      expect(Number(markers[0]?.deleted_at)).toBeGreaterThan(rowStamp);
      expect((await saved(client)).entries).toEqual(before.entries);
      await expectOtherUntouched(client);
    },
  );

  it.each<{ name: string; blocked: Statement[]; free: Statement[]; on: string }>([
    { name: 'the Entry is not stored', blocked: [], free: [entry('e1')], on: 'e1' },
    {
      name: 'its Account is closed',
      blocked: [savings(true), entry('e1', { accountId: 'savings' as AccountId })],
      free: [savings(false), entry('e1', { accountId: 'savings' as AccountId })],
      on: 'e1',
    },
    {
      name: 'the Account the Transfer goes to is closed, removed from the From half',
      blocked: transfer('cash', true),
      free: transfer('cash', false),
      on: 't-out',
    },
    {
      name: 'the Account the Transfer comes from is closed, removed from the To half',
      blocked: transfer('savings', true),
      free: transfer('savings', false),
      on: 't-in',
    },
  ])('does nothing while $name, and works otherwise', async ({ blocked, free, on }) => {
    const row = storedAttachment({ entryId: eid(on) });
    const shut = await openWith(...blocked, row);
    const before = await saved(shut);
    await unlink(shut, 'at1', 9000);
    expect(await saved(shut)).toEqual(before);
    expect(await attachmentMarkers(shut)).toEqual([]);

    const twin = await openWith(...free, row);
    const stored = await saved(twin);
    await unlink(twin, 'at1', 9000);
    expect((await saved(twin)).entries).toEqual(stored.entries);
    expect((await saved(twin)).attachments.map((r) => r.id)).toEqual(['at-other']);
    expect((await attachmentMarkers(twin)).map((r) => r.row_id)).toEqual(['at1']);
    await expectOtherUntouched(twin);
  });

  it('sent again later leaves the one marker unchanged', async () => {
    const client = await openWith(...one);
    const { entries } = await saved(client);
    await unlink(client, 'at1', 3000);
    const first = await attachmentMarkers(client);
    expect(first).toHaveLength(1);
    const before = await saved(client);
    expect(before.entries).toEqual(entries);
    await unlink(client, 'at1', 9000);
    expect(await attachmentMarkers(client)).toEqual(first);
    expect(await saved(client)).toEqual(before);
    await expectOtherUntouched(client);
  });

  it('sent twice in one save leaves one marker with the first stamp', async () => {
    const client = await openWith(...one);
    const { entries } = await saved(client);
    await client.transaction([
      ...unlinkAttachmentStatements('at1', utcMillis(3000)),
      ...unlinkAttachmentStatements('at1', utcMillis(9000)),
    ]);
    expect((await saved(client)).entries).toEqual(entries);
    const markers = await attachmentMarkers(client);
    expect(markers).toHaveLength(1);
    expect(Number(markers[0]?.deleted_at)).toBeLessThan(9000);
    expect(await leftOnE1(client)).toEqual(['stays']);
    await expectOtherUntouched(client);
  });

  it('of an id never stored leaves no marker, and a later link of that id works', async () => {
    const client = await openWith(...one);
    const before = await saved(client);
    await unlink(client, 'late', 3000);
    expect(await attachmentMarkers(client)).toEqual([]);
    expect(await saved(client)).toEqual(before);
    await link(client, testAttachment({ id: 'late' }));
    expect((await leftOnE1(client)).sort()).toEqual(['at1', 'late', 'stays']);
    expect((await saved(client)).entries).toEqual(before.entries);
    await expectOtherUntouched(client);
  });

  it('is not undone by a link with the same id that arrives after it', async () => {
    const client = await openWith(...one);
    await unlink(client, 'at1', 3000);
    await link(client, testAttachment());
    expect(await leftOnE1(client)).toEqual(['stays']);
    await link(client, testAttachment({ id: 'fresh' }));
    expect((await leftOnE1(client)).sort()).toEqual(['fresh', 'stays']);
    await expectOtherUntouched(client);
  });
});
