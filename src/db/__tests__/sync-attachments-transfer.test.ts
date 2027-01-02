/**
 * M5.5 facts §4 and #36 stories 30 and 39: a receipt on a Transfer that another Device deletes.
 * The link stamps both halves with its own time, so the newer of the two wins for both.
 */
import { afterEach, describe, expect, it } from 'vitest';

import {
  type AccountId,
  buildDeleteBundle,
  type CivilDate,
  DEFAULT_ACCOUNT_ID,
  type EntryId,
  type MinorUnits,
  utcMillis,
} from '@/domain';

import { listAttachments } from '../repositories/attachments-repository';
import { getTransferHalves } from '../repositories/entries-repository';
import { deleteBundleStatements } from '../repositories/recently-deleted-repository';
import { createTransferStatements } from '../repositories/transfer-statements';
import { accountStatement, testAccount } from '../testing/account-fixture';
import { testTransfer } from '../testing/entry-fixture';
import { storedAttachment } from './helpers/attachments';
import { attachmentsOn, entriesOn, link, receiptOf } from './helpers/sync-attachments';
import { apart, entryIds, entryStatement, holdings } from './helpers/sync-data';
import { createWorld, type Device } from './helpers/sync-devices';

const world = createWorld();
afterEach(() => {
  world.end();
});

/** 50.00 from Cash to Savings on 2026-03-09, stamped 1000. */
const halves = testTransfer('tg1', DEFAULT_ACCOUNT_ID, 'acc-1' as AccountId, {
  amount: 5000 as MinorUnits,
  occurredOn: '2026-03-09' as CivilDate,
  createdAt: utcMillis(1000),
  updatedAt: utcMillis(1000),
});

const pair = async () => {
  const a = await world.device({
    seed: [
      accountStatement(testAccount({ name: 'Savings' })),
      ...createTransferStatements(halves),
      entryStatement('food', 1000, { amount: 555 as MinorUnits }),
      storedAttachment({ id: 'food-1', entryId: 'food' as EntryId }),
    ],
  });
  const b = await world.device();
  return [a, b] as const;
};

async function deleteTransferAt(device: Device, at: number) {
  const [out, into] = await getTransferHalves(device.database.client, 'tg1');
  if (!out || !into) throw new Error('no transfer tg1');
  const bundle = buildDeleteBundle(
    [{ type: 'transfer', halves: [out, into], fromName: 'Cash', toName: 'Savings' }],
    utcMillis(at),
    'g-tg1',
  );
  await device.save('entry:delete', deleteBundleStatements(bundle));
}

const receiptOnFromHalf = (device: Device, at: number) =>
  link(device, receiptOf('at1', at, { entryId: 'tg1-out' as EntryId }));

const money = async (device: Device) =>
  (await entriesOn(device)).map((row) => [row.id, row.amount, row.account_id, row.occurred_on]);

const listed = async (device: Device, entryId: string, transferGroup: string | null) =>
  (
    await listAttachments(device.database.client, {
      entryId: entryId as EntryId,
      transferGroup,
    })
  ).map((one) => one.id);

/** The plain Entry and its receipt, every column. */
const untouched = async (device: Device) => ({
  entry: (await entriesOn(device)).find((row) => row.id === 'food'),
  receipt: (await attachmentsOn(device)).find((row) => row.id === 'food-1'),
});

describe('a Transfer deleted on one Device while a receipt is added on the other', () => {
  it('receipt newer than the delete: both halves and the receipt are on both Devices', async () => {
    const [a, b] = await pair();
    const before = await untouched(a);

    await apart([a, b], async () => {
      await deleteTransferAt(b, 5000);
      await receiptOnFromHalf(a, 6000);
    });

    for (const device of [a, b]) {
      expect(await money(device)).toEqual([
        ['food', 555, 'default', '2026-12-12'],
        ['tg1-in', 5000, 'acc-1', '2026-03-09'],
        ['tg1-out', 5000, 'default', '2026-03-09'],
      ]);
      expect(await listed(device, 'tg1-out', 'tg1')).toEqual(['at1']);
      expect(await listed(device, 'tg1-in', 'tg1')).toEqual(['at1']);
      expect(await listed(device, 'food', null)).toEqual(['food-1']);
      expect(await untouched(device)).toEqual(before);
    }
    expect(await holdings(a)).toEqual(await holdings(b));
  });

  it('delete newer than the receipt: both halves are gone on both Devices', async () => {
    const [a, b] = await pair();
    const before = await untouched(a);

    await apart([a, b], async () => {
      await receiptOnFromHalf(a, 4000);
      await deleteTransferAt(b, 5000);
    });

    for (const device of [a, b]) {
      expect(await entryIds(device)).toEqual(['food']);
      expect(await untouched(device)).toEqual(before);
    }
    expect(await holdings(a)).toEqual(await holdings(b));
  });
});
