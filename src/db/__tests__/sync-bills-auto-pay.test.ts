/** Plan §2 "Money-write cases", rows 1, 2 and 5, on two Devices and in both Drive files. */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import type { MinorUnits } from '@/domain';

import { createEntryStatement } from '../repositories/entries-repository';
import { sub } from '../../app/__tests__/helpers/auto-pay-rows';
import { accountStatement, testAccount } from '../testing/account-fixture';
import { testTransfer } from '../testing/entry-fixture';
import {
  autoPay,
  comeOnline,
  deleteBill,
  editBill,
  expectSettled,
  goOffline,
  type Pair,
  setClock,
  start,
  twoDevices,
} from './helpers/sync-bills';
import { createWorld } from './helpers/sync-devices';

const world = createWorld();
beforeEach(() => {
  vi.useFakeTimers({ toFake: ['Date'] });
});
afterEach(() => {
  world.end();
  vi.useRealTimers();
});

const cents = (amount: number) => amount as MinorUnits;
const billOf = (dueOn: string) => createEntryStatement(sub('bill', dueOn, { amount: cents(4500) }));

const ORDERS = [
  ['phone', 'laptop'],
  ['laptop', 'phone'],
] as const;

const online = (pair: Pair, [first, second]: (typeof ORDERS)[number]) =>
  comeOnline(pair[first], pair[second]);

// Paid on its Due date: "original day" is on by default (ADR 0050).
const ONE_PERIOD = [
  'bill posted 2026-12-05 2026-12-05 4500',
  'bill_n1 scheduled 2027-01-05 2027-01-05 4500',
];

describe.each(ORDERS)('§2 row 1, both auto-pay offline; %s comes online first', (...order) => {
  async function bothPay(pair: Pair, paid: number) {
    goOffline(pair);
    setClock('2026-12-12');
    expect(await start(pair.phone, '2026-12-12')).toBe(paid);
    expect(await start(pair.laptop, '2026-12-12')).toBe(paid);
    await online(pair, order);
  }

  it('row 1: one paid row and one next row', async () => {
    const pair = await twoDevices(world, [billOf('2026-12-05')]);
    await bothPay(pair, 1);
    await expectSettled(world, pair, { rows: ONE_PERIOD, gone: [] }, '2026-12-12');
  });

  it('row 1: three periods at once are paid once each', async () => {
    const pair = await twoDevices(world, [billOf('2026-10-05')], '2026-10-01');
    await bothPay(pair, 3);
    const rows = [
      'bill posted 2026-10-05 2026-10-05 4500',
      'bill_n1 posted 2026-11-05 2026-11-05 4500',
      'bill_n2 posted 2026-12-05 2026-12-05 4500',
      'bill_n3 scheduled 2027-01-05 2027-01-05 4500',
    ];
    await expectSettled(world, pair, { rows, gone: [] }, '2026-12-12');
  });

  it('row 1: a Transfer is one paid pair and one next pair, in one new group', async () => {
    const savings = accountStatement(testAccount({ name: 'Savings' }));
    const halves = testTransfer('t', 'default' as never, 'acc-1' as never, {
      ...sub('t', '2026-12-05', { amount: cents(4500) }),
      kind: 'transfer',
      categoryId: null,
    }).map(createEntryStatement);
    const pair = await twoDevices(world, [savings, ...halves]);
    await bothPay(pair, 1);
    const rows = [
      't-in posted 2026-12-05 2026-12-05 4500',
      't-in_n1 scheduled 2027-01-05 2027-01-05 4500',
      't-out posted 2026-12-05 2026-12-05 4500',
      't-out_n1 scheduled 2027-01-05 2027-01-05 4500',
    ];
    await expectSettled(world, pair, { rows, gone: [] }, '2026-12-12');
    const groups = await pair.laptop.query(
      'SELECT id, transfer_group AS g FROM entries ORDER BY id',
    );
    expect(groups.map((row) => row.g)).toEqual(['t', 't_n1', 't', 't_n1']);
  });
});

describe.each(ORDERS)('§2 row 2, the phone touches the next bill; %s first', (...order) => {
  /** The phone pays and then has its way with the next bill; the laptop pays hours later. */
  async function play(change: (pair: Pair) => Promise<void>) {
    const pair = await twoDevices(world, [billOf('2026-12-05')]);
    goOffline(pair);
    setClock('2026-12-12');
    expect(await start(pair.phone, '2026-12-12')).toBe(1);
    await change(pair);
    setClock('2026-12-12', '20:00');
    expect(await start(pair.laptop, '2026-12-12')).toBe(1);
    await online(pair, order);
    return pair;
  }

  it('row 2: the phone’s changed next bill stays', async () => {
    const pair = await play(({ phone }) => editBill(phone, 'bill_n1', { amount: cents(5200) }));
    const rows = [ONE_PERIOD[0] ?? '', 'bill_n1 scheduled 2027-01-05 2027-01-05 5200'];
    await expectSettled(world, pair, { rows, gone: [] }, '2026-12-12');
  });

  it('row 2: the phone’s deleted next bill stays deleted', async () => {
    const pair = await play(({ phone }) => deleteBill(phone, 'bill_n1'));
    const expected = { rows: [ONE_PERIOD[0] ?? ''], gone: ['bill_n1'], binned: 1 };
    await expectSettled(world, pair, expected, '2026-12-12');
  });
});

describe.each(ORDERS)(
  '§2 row 5, a paid bill that was uploaded is deleted; %s first',
  (...order) => {
    const expected = { rows: [ONE_PERIOD[1] ?? ''], gone: ['bill'], binned: 1 };

    /** The laptop's Auto-payment is in Drive and on both Devices. */
    async function uploadedPayment() {
      const pair = await twoDevices(world, [billOf('2026-12-05')]);
      setClock('2026-12-12');
      expect(await autoPay(pair.laptop, '2026-12-12')).toBe(1);
      await world.settle();
      return pair;
    }

    it.each(['phone', 'laptop'] as const)(
      'row 5: deleted on the %s, the next stays',
      async (who) => {
        const pair = await uploadedPayment();
        goOffline(pair);
        setClock('2026-12-13');
        await deleteBill(pair[who], 'bill');
        await online(pair, order);
        await expectSettled(world, pair, expected, '2026-12-13');
      },
    );

    it('row 5: the other Device had auto-paid it too, offline: the next still stays', async () => {
      const pair = await twoDevices(world, [billOf('2026-12-05')]);
      pair.phone.net.setOffline(true);
      setClock('2026-12-12');
      expect(await autoPay(pair.laptop, '2026-12-12')).toBe(1);
      await pair.laptop.check();
      expect(await start(pair.phone, '2026-12-12')).toBe(1);
      pair.laptop.net.setOffline(true);
      setClock('2026-12-13');
      await deleteBill(pair.laptop, 'bill');
      await online(pair, order);
      await expectSettled(world, pair, expected, '2026-12-13');
    });
  },
);
