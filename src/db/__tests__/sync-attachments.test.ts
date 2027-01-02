/** M5.5 facts §2 and #36 stories 39 and 40: Attachments between two whole Devices. */
import { afterEach, describe, expect, it } from 'vitest';

import { type CivilDate, type EntryId, type MinorUnits, utcMillis } from '@/domain';

import { listAttachments } from '../repositories/attachments-repository';
import { planRestoreItem } from '../repositories/recently-deleted-restore';
import { storedAttachment } from './helpers/attachments';
import { attachmentsOn, entriesOn, link, receiptOf, unlink } from './helpers/sync-attachments';
import { apart, deleteEntry, entryIds, entryStatement, holdings } from './helpers/sync-data';
import { createWorld, type Device } from './helpers/sync-devices';
import { joinChoice } from './helpers/sync-scenarios';

const world = createWorld();
afterEach(() => {
  world.end();
});

const rent = entryStatement('rent', 1000, {
  amount: 4321 as MinorUnits,
  occurredOn: '2026-03-09' as CivilDate,
});
const food = entryStatement('food', 1000, { amount: 555 as MinorUnits });
const foodReceipt = storedAttachment({ id: 'food-1', entryId: 'food' as EntryId });

const pair = async () => {
  const a = await world.device({ seed: [rent, food, foodReceipt] });
  const b = await world.device();
  return [a, b] as const;
};

const money = async (device: Device) =>
  (await entriesOn(device)).map((row) => [row.id, row.amount, row.account_id, row.occurred_on]);

const MONEY = [
  ['food', 555, 'default', '2026-12-12'],
  ['rent', 4321, 'default', '2026-03-09'],
];

const ids = async (device: Device) => (await attachmentsOn(device)).map((row) => row.id);

const listed = async (device: Device, entryId: string) =>
  (
    await listAttachments(device.database.client, {
      entryId: entryId as EntryId,
      transferGroup: null,
    })
  ).map((one) => one.id);

const many = (prefix: string, count: number, at: number) =>
  Array.from({ length: count }, (_, i) =>
    receiptOf(`${prefix}-${String(i).padStart(2, '0')}`, at + i, { entryId: 'rent' as EntryId }),
  );

describe('an Attachment added or removed on one Device', () => {
  it('linked on A is on B with every column, and the Entry keeps its money', async () => {
    const [a, b] = await pair();

    await link(
      a,
      receiptOf('at1', 5000, {
        entryId: 'rent' as EntryId,
        fileName: 'Lease March.pdf',
        mediaType: 'application/pdf',
        size: 48213,
      }),
    );
    await world.settle();

    const rows = await attachmentsOn(b);
    expect(rows.find((row) => row.id === 'at1')).toEqual({
      id: 'at1',
      entry_id: 'rent',
      drive_file_id: 'drive-file-at1',
      file_name: 'Lease March.pdf',
      media_type: 'application/pdf',
      size: 48213,
      created_at: 5000,
      updated_at: 5000,
    });
    expect(rows.map((row) => row.id)).toEqual(['at1', 'food-1']);
    for (const device of [a, b]) expect(await money(device)).toEqual(MONEY);
    expect(await holdings(a)).toEqual(await holdings(b));
  });

  it('unlinked on A is gone on B; the other receipt and both Entries stay', async () => {
    const [a, b] = await pair();
    await link(a, receiptOf('at1', 5000, { entryId: 'rent' as EntryId }));
    await world.settle();
    expect(await ids(b)).toEqual(['at1', 'food-1']);

    await unlink(a, ['at1'], 6000);
    await world.settle();

    for (const device of [a, b]) {
      expect(await ids(device)).toEqual(['food-1']);
      expect(await money(device)).toEqual(MONEY);
    }
    expect(await holdings(a)).toEqual(await holdings(b));
  });
});

describe('story 40: receipts added to one Entry on two Devices', () => {
  it.each([
    ['one each', 1, 1],
    ['thirty each, 60 together, above the limit of 50', 30, 30],
  ])('are all kept: %s', async (_, onA, onB) => {
    const [a, b] = await pair();
    const fromA = many('a', onA, 5000);
    const fromB = many('b', onB, 6000);

    await apart([a, b], async () => {
      await link(a, ...fromA);
      await link(b, ...fromB);
    });

    const all = [...fromA, ...fromB].map((one) => one.id);
    for (const device of [a, b]) {
      expect(await listed(device, 'rent')).toEqual(all);
      expect(await listed(device, 'food')).toEqual(['food-1']);
      expect(await money(device)).toEqual(MONEY);
    }
    expect(await holdings(a)).toEqual(await holdings(b));
  });
});

describe('story 39: the newer of a delete and an added receipt wins', () => {
  it('Entry deleted on B, receipt added later on A: Entry and receipt are on both', async () => {
    const [a, b] = await pair();

    await apart([a, b], async () => {
      await deleteEntry(b, 'rent', 5000);
      await link(a, receiptOf('at1', 6000, { entryId: 'rent' as EntryId }));
    });

    for (const device of [a, b]) {
      expect(await money(device)).toEqual(MONEY);
      expect(await listed(device, 'rent')).toEqual(['at1']);
      expect(await listed(device, 'food')).toEqual(['food-1']);
    }
    expect(await holdings(a)).toEqual(await holdings(b));
  });

  it('receipt added on A, Entry deleted later on B: gone, row stored, back with a restore', async () => {
    const [a, b] = await pair();

    await apart([a, b], async () => {
      await link(a, receiptOf('at1', 5000, { entryId: 'rent' as EntryId }));
      await deleteEntry(b, 'rent', 6000);
    });

    for (const device of [a, b]) {
      expect(await entryIds(device)).toEqual(['food']);
      expect(await ids(device)).toEqual(['at1', 'food-1']);
    }
    expect(await holdings(a)).toEqual(await holdings(b));

    const plan = await planRestoreItem(b.database.client, 'g-rent:rent', utcMillis(7000));
    await b.save('recently-deleted:restore', plan.statements);
    await world.settle();

    for (const device of [a, b]) {
      expect(await money(device)).toEqual(MONEY);
      expect(await listed(device, 'rent')).toEqual(['at1']);
    }
    expect(await holdings(a)).toEqual(await holdings(b));
  });
});

describe('"Replace with my Drive data"', () => {
  it('drops this Device’s Attachments and brings those in Drive with their Entries', async () => {
    const { a, b } = await joinChoice(world);
    await link(a, receiptOf('in-drive', 5000, { entryId: 'rent' as EntryId }));
    await a.quiet();
    await link(b, receiptOf('own', 5000, { entryId: 'tea' as EntryId }));
    await b.quiet();
    await b.check();
    expect(await ids(b)).toEqual(['own']);
    expect(await entryIds(b)).toEqual(['tea']);

    await b.database.sync.replace();
    await world.settle();

    for (const device of [a, b]) {
      expect(await ids(device)).toEqual(['in-drive']);
      expect(await listed(device, 'rent')).toEqual(['in-drive']);
      expect(await money(device)).toEqual([['rent', 1100, 'default', '2026-12-12']]);
    }
    expect(await holdings(a)).toEqual(await holdings(b));
  });
});
