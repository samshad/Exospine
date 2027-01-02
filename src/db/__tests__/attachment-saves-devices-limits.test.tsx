/** M5.5 build plan §6: the other Device filled the Entry, closed its Account or paid the bill. */
import { afterEach, beforeEach, expect, it, vi } from 'vitest';

import {
  groceries,
  NEIGHBOUR,
  NEIGHBOUR_LINK,
  SAVINGS,
  trashed,
} from './helpers/attachment-saves-rows';
import { linked, NEXT, PAID, planOf, seedBill, stored, BILL } from './helpers/attachment-saves-s3';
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
import { entriesOn } from './helpers/sync-attachments';
import { setClock } from './helpers/sync-bills';
import { createWorld } from './helpers/sync-devices';
import { createEntryStatement } from '../repositories/entries-repository';
import type { MinorUnits } from '@/domain';

const world = createWorld();
beforeEach(() => {
  vi.useFakeTimers({ toFake: ['Date'] });
  setClock('2026-12-10');
});
afterEach(() => {
  world.end();
  vi.useRealTimers();
});

const SAVED = 'e1 posted 4500 outflow sav 2026-12-05 -';
const names = (count: number) =>
  Array.from({ length: count }, (_, at) => `r${String(at + 1).padStart(2, '0')}.pdf`);
const onE1 = (files: readonly string[]) => [...files.map((name) => `e1 ${name}`), NEIGHBOUR_LINK];

/** Both hold $45.00 out of Savings with `count` receipts. */
const withReceipts = (count: number) =>
  twoSaves(world, [
    createEntryStatement(groceries({ accountId: SAVINGS })),
    ...names(count).map((fileName) =>
      storedAttachment({ id: `at-${fileName}`, fileName, driveFileId: `drive-${fileName}` }),
    ),
  ]);

it('two Devices add up to 49 each: 51 rows, all kept on both', async () => {
  const pair = await withReceipts(47);
  offline(pair);
  for (const [app, files] of [
    [pair.laptop, ['l1.png', 'l2.png']],
    [pair.phone, ['p1.png', 'p2.png']],
  ] as const) {
    const add = [await app.upload(files[0]), await app.upload(files[1])];
    expect(await app.saveEdit('e1', SAME, { add })).toBeNull();
    setClock('2026-12-11');
  }

  await sync(pair);

  const all = [...names(47), 'l1.png', 'l2.png', 'p1.png', 'p2.png'];
  expect(all).toHaveLength(51);
  await bothHold(pair, { money: [SAVED, NEIGHBOUR], links: onE1(all).sort() });
});

interface Meanwhile {
  name: string;
  receipts: number;
  /** What the phone does while the laptop's photo is going up. */
  phone: (pair: Pair, receipt: string) => Promise<unknown>;
  message: string;
  after: readonly string[];
}

const MEANWHILE: Meanwhile[] = [
  {
    name: 'filled it to 50',
    receipts: 49,
    phone: async ({ phone }, receipt) => {
      expect(await phone.saveEdit('e1', SAME, { add: [receipt] })).toBeNull();
    },
    message: 'An entry can hold 50 attachments.',
    after: [...names(49), 'p.png'],
  },
  {
    name: 'closed the Account',
    receipts: 1,
    phone: ({ phone }) =>
      phone.device.save('account:close', [
        {
          sql: 'UPDATE accounts SET is_closed = 1, updated_at = ? WHERE id = ?',
          params: [Date.now(), SAVINGS],
        },
      ]),
    message: 'The attachment was not added, because its account is closed.',
    after: names(1),
  },
];

it.each(MEANWHILE)(
  'the other Device $name before the late link: no row, told, file trashed',
  async ({ receipts, phone, message, after }) => {
    const pair = await withReceipts(receipts);
    const { laptop } = pair;
    // Up before the upload is held: both Devices send files through one Drive.
    const receipt = await pair.phone.upload('p.png');
    const photo = await pickHeld(laptop, 'b.png');
    expect(await laptop.saveEdit('e1', SAME, { add: [photo.id] })).toBeNull();
    photo.leave();
    setClock('2026-12-11');
    await phone(pair, receipt);
    await pair.phone.device.quiet();
    await pair.phone.device.check();
    await laptop.device.check();
    const entries = await entriesOn(laptop.device);

    photo.arrive();
    await laptop.settled();
    await vi.waitFor(() => {
      expect(trashed(laptop.drive)).toContain('b.png');
    });

    expect(laptop.messages()).toEqual([message]);
    expect(trashed(laptop.drive).filter((name) => name !== 'p.png')).toEqual(['b.png']);
    expect(await entriesOn(laptop.device)).toEqual(entries);
    laptop.dismiss(laptop.messageIds()[0] ?? '');
    await sync(pair);
    await bothHold(pair, { money: [SAVED, NEIGHBOUR], links: onE1(after).sort() });
  },
);

it.each([
  ['still going up', false],
  ['already up', true],
])(
  'the other Device paid the bill first, then Mark paid with a photo %s: paid once',
  async (_, finished) => {
    const pair = await twoSaves(world, [seedBill]);
    const { phone, laptop } = pair;
    expect(await phone.resolve(planOf([BILL]))).toBeNull();
    await phone.device.quiet();
    await sync(pair);
    await bothHold(pair, { money: stored([PAID, NEXT]), links: linked() });

    const photo = finished
      ? { id: await laptop.upload('a.png'), arrive: () => undefined }
      : await pickHeld(laptop, 'a.png');
    // The editor was opened while the bill was waiting, and has 13.00 typed in.
    const stale = planOf([BILL], 'pay', 1300 as MinorUnits);
    expect(await laptop.resolve(stale, 'e1', { add: [photo.id] })).toBeNull();
    photo.arrive();
    await laptop.settled();
    await sync(pair);

    await bothHold(pair, { money: stored([PAID, NEXT]), links: linked('e1 a.png') });
    nothingTrashed(laptop);
  },
);
