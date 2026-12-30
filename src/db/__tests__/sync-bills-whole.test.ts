/**
 * Plan §3 on two whole Devices: the two QA2 examples of "A beaten Auto-payment", "An Installment
 * never vanishes", and a bill that a person pays on both Devices offline (§2 "one payment").
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import type { MinorUnits } from '@/domain';

import {
  autoPay,
  billOf,
  comeOnline,
  deleteBill,
  editBill,
  expectSettled,
  goOffline,
  line,
  ORDERS,
  type Row,
  setClock,
  start,
  twoDevices,
} from './helpers/sync-bills';
import { uploaded } from './helpers/sync-data';
import { createWorld } from './helpers/sync-devices';
import {
  expectRemaining,
  installments,
  loanDevices,
  loanLine,
  renameLoan,
  waiting,
} from './helpers/sync-installments';
import { pressPay } from './helpers/sync-presses';

const world = createWorld();
beforeEach(() => {
  vi.useFakeTimers({ toFake: ['Date'] });
});
afterEach(() => {
  world.end();
  vi.useRealTimers();
});

/** `line`, then the note if there is one. */
const noted = (row: Row) => [line(row), ...(row.note ? [row.note as string] : [])].join(' ');

describe.each(ORDERS)('§3 on two whole Devices; %s first', (...order) => {
  const [first, second] = order;

  it('QA2: a note on the paid March bill; April, May and June stay', async () => {
    const pair = await twoDevices(world, [billOf('2027-03-05')], '2027-03-01');
    goOffline(pair);
    setClock('2027-03-10');
    expect(await start(pair.phone, '2027-03-10')).toBe(1);
    await editBill(pair.phone, 'bill', { note: 'paid by card' });
    setClock('2027-05-12');
    expect(await start(pair.laptop, '2027-05-12')).toBe(3);
    await comeOnline(pair[first], pair[second]);

    const rows = [
      'bill posted 2027-03-05 2027-03-05 4500 paid by card',
      'bill_n1 posted 2027-04-05 2027-04-05 4500',
      'bill_n2 posted 2027-05-05 2027-05-05 4500',
      'bill_n3 scheduled 2027-06-05 2027-06-05 4500',
    ];
    await expectSettled(world, pair, { rows, gone: [], line: noted }, '2027-05-12');
  });

  it('QA2: a person raised the waiting April bill to $60, Auto-pay paid it: April and May stay', async () => {
    const pair = await twoDevices(world, [billOf('2027-03-05')], '2027-03-01');
    goOffline(pair);
    setClock('2027-03-10');
    expect(await start(pair.laptop, '2027-03-10')).toBe(1);
    setClock('2027-03-11');
    await editBill(pair.laptop, 'bill_n1', { amount: 6000 as MinorUnits });
    setClock('2027-03-12');
    await deleteBill(pair.phone, 'bill'); // The change that beats the laptop's paid March.
    setClock('2027-04-10');
    expect(await autoPay(pair.laptop, '2027-04-10')).toBe(1);
    await comeOnline(pair[first], pair[second]);

    const rows = [
      'bill_n1 posted 2027-04-05 2027-04-05 6000',
      'bill_n2 scheduled 2027-05-05 2027-05-05 6000',
    ];
    await expectSettled(world, pair, { rows, gone: ['bill'], binned: 1 }, '2027-04-10');
  });

  it('a person pays the same bill on both Devices offline: one payment, one next bill', async () => {
    const pair = await twoDevices(world, [billOf('2026-12-05')]);
    goOffline(pair);
    setClock('2026-12-11');
    await pressPay(pair.phone, 'bill', '2026-12-11', 4500);
    setClock('2026-12-12');
    await pressPay(pair.laptop, 'bill', '2026-12-12', 5000);
    await comeOnline(pair[first], pair[second]);

    // The later press stands; the next bill keeps the planned $45.00.
    const rows = [
      'bill posted 2026-12-05 2026-12-12 5000',
      'bill_n1 scheduled 2027-01-05 2027-01-05 4500',
    ];
    await expectSettled(world, pair, { rows, gone: [] }, '2026-12-12');
  });

  it('§3: paid by a person, then deleted on the phone: the next bill stays', async () => {
    const pair = await twoDevices(world, [billOf('2026-12-05')]);
    goOffline(pair);
    setClock('2026-12-11');
    await pressPay(pair.laptop, 'bill', '2026-12-11', 4500);
    setClock('2026-12-12');
    await deleteBill(pair.phone, 'bill');
    await comeOnline(pair[first], pair[second]);

    const rows = ['bill_n1 scheduled 2027-01-05 2027-01-05 4500'];
    await expectSettled(world, pair, { rows, gone: ['bill'], binned: 1 }, '2026-12-12');
  });
});

describe('§3 "An Installment never vanishes"', () => {
  it('stays when its payment is deleted and a third Device still holds it changed', async () => {
    const { pair, ids } = await loanDevices(world);
    const [i1 = ''] = ids;
    const tablet = await world.device();
    await world.settle();
    goOffline(pair);
    tablet.net.setOffline(true);
    setClock('2026-12-02');
    await renameLoan(tablet, 'Tablet loan');
    const title = (await waiting(tablet))[0]?.title;
    setClock('2026-12-03');
    await renameLoan(pair.phone, 'Phone loan');
    setClock('2026-12-12');
    await start(pair.laptop, '2026-12-12');
    // The laptop uploads its Auto-payment first, so the payment stays and the Installment goes.
    await comeOnline(pair.laptop, pair.phone);
    for (const device of [pair.phone, pair.laptop]) {
      expect((await waiting(device)).map((row) => row.id)).toEqual(ids.slice(1));
    }
    setClock('2026-12-12', '16:00');
    await deleteBill(pair.phone, `${i1}_p`);
    await world.settle();
    tablet.net.setOffline(false);
    await world.settle();

    const devices = { phone: pair.phone, laptop: pair.laptop, tablet };
    for (const [name, device] of Object.entries(devices)) {
      const held = await waiting(device);
      expect(held.find((row) => row.id === i1)?.title, name).toBe(title);
      const stored = await device.query(`SELECT * FROM entries WHERE status = 'scheduled'`);
      expect(stored.map(loanLine).sort(), name).toEqual(installments(ids).sort());
      const file = await uploaded(world.drive, device);
      const filed = file.entries.filter((row) => row.status === 'scheduled');
      expect(filed.map((row) => loanLine({ ...row })).sort(), `${name} file`).toEqual(
        installments(ids).sort(),
      );
      expect(file.entries.map((row) => row.id).sort(), `${name} file`).toEqual(
        (await device.query('SELECT id FROM entries')).map((row) => row.id).sort(),
      );
    }
    await expectRemaining(devices, 80000, 0);
  });
});
