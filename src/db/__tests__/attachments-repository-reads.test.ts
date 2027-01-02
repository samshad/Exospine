// @vitest-environment node
import { type AccountId, DEFAULT_ACCOUNT_ID, type UtcMillis } from '@/domain';
import { describe, expect, it } from 'vitest';

import { entriesWithAttachments, listAttachments } from '../repositories/attachments-repository';
import { createEntryStatement } from '../repositories/entries-repository';
import { testTransfer } from '../testing/entry-fixture';
import { eid, entry, openWith, transfer } from './attachments-repository-setup';
import { storedAttachment, testAttachment } from './helpers/attachments';

const at = (id: string, entryId: string, createdAt: number) =>
  storedAttachment({ id, entryId: eid(entryId), createdAt: createdAt as UtcMillis });

const ids = (rows: readonly { id: string }[]) => rows.map((row) => row.id);

describe('the Attachments of an Entry', () => {
  it('come oldest first, and by id when added at the same time', async () => {
    const client = await openWith(
      entry('e1'),
      at('a', 'e1', 3000),
      at('z', 'e1', 1000),
      at('c', 'e1', 2000),
      at('b', 'e1', 2000),
    );
    const rows = await listAttachments(client, { entryId: eid('e1'), transferGroup: null });
    expect(ids(rows)).toEqual(['z', 'b', 'c', 'a']);
  });

  it('are only its own, with every field as stored', async () => {
    const client = await openWith(entry('e1'), storedAttachment());
    const rows = await listAttachments(client, { entryId: eid('e1'), transferGroup: null });
    expect(rows).toEqual([testAttachment()]);
  });

  it('are none for an Entry without a receipt', async () => {
    const client = await openWith(entry('e1'), entry('bare'), storedAttachment());
    const rows = await listAttachments(client, { entryId: eid('bare'), transferGroup: null });
    expect(rows).toEqual([]);
  });

  it.each(['t-out', 't-in'])(
    'are those of both halves of a Transfer, asked from %s',
    async (id) => {
      const second = testTransfer('u', DEFAULT_ACCOUNT_ID, 'savings' as AccountId);
      const client = await openWith(
        ...transfer('cash', false),
        ...second.map(createEntryStatement),
        at('from', 't-out', 2000),
        at('to', 't-in', 1000),
        at('elsewhere', 'u-out', 500),
      );
      const rows = await listAttachments(client, { entryId: eid(id), transferGroup: 't' });
      expect(ids(rows)).toEqual(['to', 'from']);
    },
  );
});

describe('which Entries have a receipt', () => {
  it('names only those with a row of their own', async () => {
    const client = await openWith(entry('e1'), entry('bare'), storedAttachment());
    const found = await entriesWithAttachments(client, [eid('e1'), eid('bare'), eid('missing')]);
    expect(found).toEqual(new Set(['e1']));
  });

  it('does not count one half of a Transfer for the other', async () => {
    const client = await openWith(...transfer('cash', false), at('from', 't-out', 1000));
    expect(await entriesWithAttachments(client, [eid('t-out'), eid('t-in')])).toEqual(
      new Set(['t-out']),
    );
    expect(await entriesWithAttachments(client, [eid('t-in')])).toEqual(new Set());
  });

  it('names none for an empty list, though receipts are stored', async () => {
    const client = await openWith(entry('e1'), storedAttachment());
    expect(await entriesWithAttachments(client, [])).toEqual(new Set());
  });

  it('answers for 1,200 ids at once', async () => {
    const withRow = ['e0', 'e499', 'e500', 'e999', 'e1000', 'e1199'];
    const client = await openWith(
      ...withRow.map((id) => at(`at-${id}`, id, 1000)),
      at('not-asked', 'e1200', 1000),
    );
    const asked = Array.from({ length: 1200 }, (_, i) => eid(`e${String(i)}`));
    const found = await entriesWithAttachments(client, asked);
    expect([...found].sort()).toEqual(['e0', 'e1000', 'e1199', 'e499', 'e500', 'e999']);
  });
});
