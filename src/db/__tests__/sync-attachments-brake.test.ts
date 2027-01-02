/** M5.5 facts §2: the Brake and the waiting count with Attachments, on whole Devices. */
import { afterEach, describe, expect, it } from 'vitest';

import { type EntryId } from '@/domain';

import { storedAttachment } from './helpers/attachments';
import { attachmentsOn, link, linkStatements, receiptOf, unlink } from './helpers/sync-attachments';
import { entryIds, entryStatement } from './helpers/sync-data';
import { createWorld, type Device } from './helpers/sync-devices';
import { behindBack, deleteMany, noticeKinds, numbered } from './helpers/sync-scenarios';

const world = createWorld();
afterEach(() => {
  world.end();
});

/** 25 receipts, all on the last Entry, which is never removed. */
const RECEIPTS = numbered(25).map((id) => `at-${id}`);

/** Both Devices have `total` Entries and 25 receipts; A then removes `gone` Entries and `ids`. */
async function removedOnA(total: number, gone: number, ids: readonly string[]) {
  const entries = numbered(total);
  const last = entries.at(-1) as EntryId;
  const a = await world.device({
    seed: [
      ...entries.map((id) => entryStatement(id)),
      ...RECEIPTS.map((id) => storedAttachment({ id, entryId: last })),
    ],
  });
  const b = await world.device();
  await behindBack(b, async () => {
    if (gone > 0) await deleteMany(a, entries.slice(0, gone));
    await unlink(a, ids, 6000);
    await a.quiet();
  });
  return { b, entries, kept: entries.slice(gone) };
}

const receiptCount = async (device: Device) => (await attachmentsOn(device)).length;

describe('the Large-deletion Brake does not count Attachments', () => {
  it('lets 25 removed Attachments through without a question', async () => {
    const { b, entries } = await removedOnA(10, 0, RECEIPTS);
    expect(await receiptCount(b)).toBe(25);

    await b.check();

    expect(noticeKinds(b)).toEqual([]);
    expect(await receiptCount(b)).toBe(0);
    expect(await entryIds(b)).toEqual(entries);
  });

  it('is not tipped by 25 removed Attachments when 20 of 300 items go', async () => {
    const { b, kept } = await removedOnA(280, 20, RECEIPTS);

    await b.check();

    expect(noticeKinds(b)).toEqual([]);
    expect(await entryIds(b)).toEqual(kept);
    expect(await receiptCount(b)).toBe(0);
  });

  it('asks for one Entry more, and its number has the 21 Entries alone', async () => {
    const { b, entries } = await removedOnA(280, 21, RECEIPTS);

    await b.check();

    expect(b.status().notices).toMatchObject([{ kind: 'brake', count: 21 }]);
    expect(await entryIds(b)).toEqual(entries);
    expect(await receiptCount(b)).toBe(25);
  });
});

/** Device A, tied and then cut off from Drive, with nothing waiting. */
async function offline() {
  const a = await world.device({ seed: [entryStatement('rent'), entryStatement('food')] });
  a.net.setOffline(true);
  await a.quiet();
  expect(a.status().waiting).toBe(0);
  return a;
}

const on = (entryId: string, id: string) => receiptOf(id, 5000, { entryId: entryId as EntryId });

describe('one receipt with its Entry is one waiting change', () => {
  it.each([
    ['one receipt', ['at1']],
    ['three receipts on one Entry', ['at1', 'at2', 'at3']],
  ])('%s: one', async (_, ids) => {
    const a = await offline();

    await link(a, ...ids.map((id) => on('rent', id)));
    await a.quiet();

    expect(await receiptCount(a)).toBe(ids.length);
    expect(a.status().waiting).toBe(1);
  });

  it('a new Entry with a receipt: one', async () => {
    const a = await offline();

    await a.save('entry:tea', [entryStatement('tea'), ...linkStatements([on('tea', 'at1')])]);
    await a.quiet();

    expect(await receiptCount(a)).toBe(1);
    expect(a.status().waiting).toBe(1);
  });

  it('receipts on two Entries: two', async () => {
    const a = await offline();

    await link(a, on('rent', 'at1'), on('food', 'at2'));
    await a.quiet();

    expect(a.status().waiting).toBe(2);
  });
});
