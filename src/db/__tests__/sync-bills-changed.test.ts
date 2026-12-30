/**
 * Plan §2 "Money-write cases", rows 3 and 4, on two Devices and in both Drive files. When the laptop
 * comes online first, its Auto-payment is uploaded before the phone's change is in Drive, so the
 * rows it made stay (plan §3: "A bill that is not in `autoMade` (uploaded ...) keeps its next one").
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import type { CivilDate, Entry, MinorUnits } from '@/domain';

import { sub } from '../../app/__tests__/helpers/auto-pay-rows';
import { createEntryStatement } from '../repositories/entries-repository';
import {
  autoPay,
  comeOnline,
  deleteBill,
  editBill,
  expectSettled,
  expectStored,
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
const day = (value: string) => value as CivilDate;
const billOf = (dueOn: string) => createEntryStatement(sub('bill', dueOn, { amount: cents(4500) }));

/** What the laptop's runs made after the bill, at the old amount and date. */
const NEXT = ['bill_n1 scheduled 2027-01-05 2027-01-05 4500'];
const NEXT_THREE = [
  'bill_n1 posted 2026-11-05 2026-11-05 4500',
  'bill_n2 posted 2026-12-05 2026-12-05 4500',
  'bill_n3 scheduled 2027-01-05 2027-01-05 4500',
];

const ORDERS = [
  ['phone', 'laptop'],
  ['laptop', 'phone'],
] as const;

/**
 * On `today`: the phone does `change` to the waiting bill, then the laptop, which has not seen
 * it, is opened and auto-pays `paid` periods of the old one.
 */
async function phoneThenLaptop(
  order: (typeof ORDERS)[number],
  dueOn: string,
  paid: number,
  change: (pair: Pair) => Promise<void>,
) {
  const pair = await twoDevices(world, [billOf(dueOn)], '2026-10-01');
  goOffline(pair);
  setClock('2026-10-02');
  await change(pair);
  setClock('2026-12-12');
  expect(await start(pair.laptop, '2026-12-12')).toBe(paid);
  const [first, second] = order;
  await comeOnline(pair[first], pair[second]);
  return pair;
}

describe.each(ORDERS)('§2 row 3, the phone deletes the waiting bill; %s first', (...order) => {
  const uploaded = order[0] === 'laptop';

  it.each([
    { name: 'one period', dueOn: '2026-12-05', paid: 1, made: ['bill_n1'], left: NEXT },
    {
      name: 'three periods',
      dueOn: '2026-10-05',
      paid: 3,
      made: ['bill_n1', 'bill_n2', 'bill_n3'],
      left: NEXT_THREE,
    },
  ])('row 3: $name, the bill and its payment are gone', async ({ dueOn, paid, made, left }) => {
    const pair = await phoneThenLaptop(order, dueOn, paid, ({ phone }) =>
      deleteBill(phone, 'bill'),
    );
    const expected = uploaded
      ? { rows: left, gone: ['bill'], binned: 1 }
      : { rows: [], gone: ['bill', ...made], binned: 1 };
    await expectSettled(world, pair, expected, '2026-12-12');
  });
});

interface Change {
  name: string;
  dueOn: string;
  paid: number;
  edit: Partial<Entry>;
  waiting: string;
  gone: string[];
  /** The rows that stay beside the bill when the laptop's payment was uploaded first. */
  left: string[];
  /** What the next run on the changed bill leaves stored, and how many it pays. */
  pays: number;
  after: string[];
}

const CHANGES: Change[] = [
  {
    name: 'its amount',
    dueOn: '2026-12-05',
    paid: 1,
    edit: { amount: cents(6000) },
    waiting: 'bill scheduled 2026-12-05 2026-12-05 6000',
    gone: ['bill_n1'],
    left: NEXT,
    pays: 1,
    after: [
      'bill posted 2026-12-05 2026-12-05 6000',
      'bill_n1 scheduled 2027-01-05 2027-01-05 6000',
    ],
  },
  {
    name: 'its amount, with three periods paid on the laptop',
    dueOn: '2026-10-05',
    paid: 3,
    edit: { amount: cents(6000) },
    waiting: 'bill scheduled 2026-10-05 2026-10-05 6000',
    gone: ['bill_n1', 'bill_n2', 'bill_n3'],
    left: NEXT_THREE,
    pays: 3,
    after: [
      'bill posted 2026-10-05 2026-10-05 6000',
      'bill_n1 posted 2026-11-05 2026-11-05 6000',
      'bill_n2 posted 2026-12-05 2026-12-05 6000',
      'bill_n3 scheduled 2027-01-05 2027-01-05 6000',
    ],
  },
  {
    name: 'its due date',
    dueOn: '2026-12-05',
    paid: 1,
    edit: {
      dueOn: day('2026-12-10'),
      occurredOn: day('2026-12-10'),
      seriesOn: day('2026-12-10'),
    },
    waiting: 'bill scheduled 2026-12-10 2026-12-10 4500',
    gone: ['bill_n1'],
    left: NEXT,
    pays: 1,
    after: [
      'bill posted 2026-12-10 2026-12-10 4500',
      'bill_n1 scheduled 2027-01-10 2027-01-10 4500',
    ],
  },
  {
    name: 'its end date',
    dueOn: '2026-12-05',
    paid: 1,
    edit: { repeatEndOn: day('2026-12-31') },
    waiting: 'bill scheduled 2026-12-05 2026-12-05 4500 until 2026-12-31',
    gone: ['bill_n1'],
    left: NEXT,
    pays: 1,
    after: ['bill posted 2026-12-05 2026-12-05 4500 until 2026-12-31'],
  },
];

describe.each(ORDERS)('§2 row 4, the phone changes the waiting bill; %s first', (...order) => {
  const uploaded = order[0] === 'laptop';

  it.each(CHANGES)('row 4: $name', async (change) => {
    const pair = await phoneThenLaptop(order, change.dueOn, change.paid, ({ phone }) =>
      editBill(phone, 'bill', change.edit),
    );
    const gone = uploaded ? [] : change.gone;
    const left = uploaded ? change.left : [];
    await expectStored(world, pair, { rows: [change.waiting, ...left], gone });

    expect(await autoPay(pair[order[0]], '2026-12-12')).toBe(uploaded ? 1 : change.pays);
    await world.settle();
    // The ids that the next run makes again keep the markers of the rows that went. A next row
    // that stayed is left as it is and no second one is made (plan §2, "The row is there").
    const rows = uploaded ? [change.after[0] ?? '', ...left] : change.after;
    await expectSettled(world, pair, { rows, gone }, '2026-12-12');
  });
});
