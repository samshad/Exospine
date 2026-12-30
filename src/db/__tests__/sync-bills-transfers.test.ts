/** Plan §3 "Half a Transfer never stays alone", on two whole Devices and in both Drive files. */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import type { MinorUnits } from '@/domain';

import { createEntryStatement } from '../repositories/entries-repository';
import { accountStatement, testAccount } from '../testing/account-fixture';
import { testTransfer } from '../testing/entry-fixture';
import {
  comeOnline,
  editBill,
  expectSettled,
  goOffline,
  ORDERS,
  type Row,
  rule,
  setClock,
  start,
  subscription,
  twoDevices,
} from './helpers/sync-bills';
import { entryStatement } from './helpers/sync-data';
import { createWorld } from './helpers/sync-devices';
import { deleteTransfer, switchToTransfer } from './helpers/sync-presses';

const world = createWorld();
beforeEach(() => {
  vi.useFakeTimers({ toFake: ['Date'] });
});
afterEach(() => {
  world.end();
  vi.useRealTimers();
});

const savings = () => accountStatement(testAccount({ name: 'Savings' }));

/** `id status cents group account direction`, and the repeat rule if it is not monthly. */
const half = (row: Row) =>
  [row.id, row.status, row.amount, row.transfer_group, row.account_id, row.direction]
    .concat(rule(row))
    .map(String)
    .join(' ');

/** A posted $12.00 Entry, `shop`, on two Devices that are then both offline. */
async function plainEntry() {
  const pair = await twoDevices(world, [savings(), entryStatement('shop')]);
  goOffline(pair);
  return pair;
}

describe.each(ORDERS)('§3 half a Transfer never stays alone; %s first', (...order) => {
  const [first, second] = order;

  it('both Devices switch one Entry to a Transfer: only the later pair stays', async () => {
    const pair = await plainEntry();
    setClock('2026-12-02');
    await switchToTransfer(pair.phone, 'shop', 'in-phone', 'g-phone');
    setClock('2026-12-03');
    await switchToTransfer(pair.laptop, 'shop', 'in-laptop', 'g-laptop');
    await comeOnline(pair[first], pair[second]);

    // A plain or one-off row has no repeat rule.
    const rows = [
      'in-laptop posted 1200 g-laptop acc-1 inflow every null null',
      'shop posted 1200 g-laptop default outflow every null null',
    ];
    await expectSettled(world, pair, { rows, gone: ['in-phone'], line: half }, '2026-12-03');
  });

  it('a later edit of the plain Entry beats the switch: the other half goes', async () => {
    const pair = await plainEntry();
    setClock('2026-12-02');
    await switchToTransfer(pair.phone, 'shop', 'in-phone', 'g-phone');
    setClock('2026-12-03');
    await editBill(pair.laptop, 'shop', { amount: 5000 as MinorUnits });
    await comeOnline(pair[first], pair[second]);

    const rows = ['shop posted 5000 null default outflow every null null'];
    await expectSettled(world, pair, { rows, gone: ['in-phone'], line: half }, '2026-12-03');
  });

  it('a deleted Transfer that the laptop auto-pays offline leaves no half', async () => {
    const halves = testTransfer('t', 'default' as never, 'acc-1' as never, {
      ...subscription('2026-12-05', { seriesId: 't' }),
      kind: 'transfer',
      categoryId: null,
    }).map(createEntryStatement);
    const pair = await twoDevices(world, [savings(), ...halves]);
    goOffline(pair);
    setClock('2026-12-02');
    await deleteTransfer(pair.phone, 't');
    expect(await pair.phone.query('SELECT id FROM entries')).toEqual([]);
    const binned = (await pair.phone.query('SELECT * FROM recently_deleted')).length;
    setClock('2026-12-12');
    expect(await start(pair.laptop, '2026-12-12')).toBe(1);
    await comeOnline(pair[first], pair[second]);

    // As row 3: an uploaded Auto-payment keeps its next pair, and never one half of it.
    const uploadedFirst = first === 'laptop';
    const rows = uploadedFirst
      ? ['t-in_n1 scheduled 4500 t_n1 acc-1 inflow', 't-out_n1 scheduled 4500 t_n1 default outflow']
      : [];
    const gone = uploadedFirst ? ['t-in', 't-out'] : ['t-in', 't-in_n1', 't-out', 't-out_n1'];
    await expectSettled(world, pair, { rows, gone, binned, line: half }, '2026-12-12');
  });
});
