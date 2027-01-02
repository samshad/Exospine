/** M5.5 build plan §6: receipts and a delete or a removal on two Devices, then Sync. */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import {
  GROCERIES,
  groceries,
  NEIGHBOUR,
  NEIGHBOUR_LINK,
  removed,
} from './helpers/attachment-saves-rows';
import {
  bothHold,
  nothingTrashed,
  offline,
  type Pair,
  pickHeld,
  SAME,
  sync,
  twoSaves,
} from './helpers/attachment-saves-s6';
import { storedAttachment } from './helpers/attachments';
import { deleteBill, setClock, withHook } from './helpers/sync-bills';
import { createWorld } from './helpers/sync-devices';
import { useRestoreGroup } from '../hooks/use-restore-writes';
import { createEntryStatement } from '../repositories/entries-repository';

const world = createWorld();
beforeEach(() => {
  vi.useFakeTimers({ toFake: ['Date'] });
  // Sunday.
  setClock('2026-12-06');
});
afterEach(() => {
  world.end();
  vi.useRealTimers();
});

/** Both hold $45.00 with the receipt `a.pdf`. */
const withReceipt = () =>
  twoSaves(world, [
    createEntryStatement(groceries()),
    storedAttachment({ id: 'at-a', fileName: 'a.pdf', driveFileId: 'drive-file-a' }),
  ]);

const BOTH_RECEIPTS = ['e1 a.pdf', 'e1 b.png', NEIGHBOUR_LINK];

it('phone deletes on Monday, laptop adds a receipt on Tuesday: the Entry with all', async () => {
  const pair = await withReceipt();
  const { phone, laptop } = pair;
  offline(pair);
  setClock('2026-12-07', '12:00');
  const photo = await pickHeld(laptop, 'b.png');
  // Saved before the phone's delete: only the late link is newer than the delete.
  expect(await laptop.saveEdit('e1', SAME, { add: [photo.id] })).toBeNull();
  setClock('2026-12-07', '18:00');
  await deleteBill(phone.device, 'e1');
  setClock('2026-12-08');
  photo.arrive();
  await laptop.settled();

  await sync(pair);

  await bothHold(pair, { money: [GROCERIES, NEIGHBOUR], links: BOTH_RECEIPTS });
  nothingTrashed(laptop);
});

const EITHER: readonly (keyof Pair)[] = ['phone', 'laptop'];

it.each(EITHER)(
  'laptop adds on Monday, phone deletes on Tuesday: both gone; Restore on the %s',
  async (where) => {
    const pair = await withReceipt();
    const { phone, laptop } = pair;
    offline(pair);
    setClock('2026-12-07');
    const receipt = await laptop.upload('b.png');
    expect(await laptop.saveEdit('e1', SAME, { add: [receipt] })).toBeNull();
    setClock('2026-12-08');
    await deleteBill(phone.device, 'e1');

    await sync(pair);

    // The rows of the receipts stay, hidden with their Entry (plan §2).
    await bothHold(pair, { money: [NEIGHBOUR], links: BOTH_RECEIPTS });

    setClock('2026-12-09');
    const device = pair[where].device;
    const [binned] = await device.query<{ group_id: string }>(
      'SELECT group_id FROM recently_deleted',
    );
    await withHook(device, useRestoreGroup, (back) => back.mutateAsync(String(binned?.group_id)));
    await sync(pair);

    await bothHold(pair, { money: [GROCERIES, NEIGHBOUR], links: BOTH_RECEIPTS });
    nothingTrashed(laptop);
  },
);

describe('removed here while the other Device is away', () => {
  const remove = (app: Pair['phone']) => app.saveEdit('e1', SAME, { remove: ['at-a'] });

  async function goneOnBoth(pair: Pair, title: string) {
    await bothHold(pair, { money: [GROCERIES, NEIGHBOUR], links: [NEIGHBOUR_LINK] });
    for (const { device } of [pair.phone, pair.laptop]) {
      expect(await removed(device)).toEqual(['at-a']);
      expect(await device.query("SELECT title FROM entries WHERE id = 'e1'")).toEqual([{ title }]);
    }
  }

  it('removed on both: gone, one marker each, no error', async () => {
    const pair = await withReceipt();
    offline(pair);
    setClock('2026-12-07');
    expect(await remove(pair.laptop)).toBeNull();
    setClock('2026-12-08');
    expect(await remove(pair.phone)).toBeNull();

    await sync(pair);

    await goneOnBoth(pair, 'Groceries');
  });

  it('removed here, and the title changed there later: row gone, newer title', async () => {
    const pair = await withReceipt();
    offline(pair);
    setClock('2026-12-07');
    expect(await remove(pair.laptop)).toBeNull();
    setClock('2026-12-08');
    expect(await pair.phone.saveEdit('e1', { title: 'Market' })).toBeNull();

    await sync(pair);

    await goneOnBoth(pair, 'Market');
  });
});
