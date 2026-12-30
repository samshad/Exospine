/**
 * Plan §9: with `newer-version`, `currency-clash` or `brake` open here, another Device restores or
 * erases. This Device learns it: it takes over, or says `erased` and keeps its data.
 */
import { afterEach, describe, expect, it } from 'vitest';

import type { MinorUnits } from '@/domain';

import { saveCurrency } from '../testing/currency-fixture';
import {
  addEntry,
  deviceFiles,
  holdings,
  ownFileName,
  rewritten,
  uploaded,
} from './helpers/sync-data';
import { createWorld, type Device } from './helpers/sync-devices';
import { amountsOf, copiesSince, copyAmounts, copyIds, standingOf } from './helpers/sync-actions';
import {
  backupOf,
  behindBack,
  noticeKinds,
  numberedItems,
  removedElsewhere,
  restoreOn,
  safetyFiles,
} from './helpers/sync-scenarios';

const world = createWorld();
afterEach(() => {
  world.end();
});

const add = (device: Device, id: string, cents: number) =>
  addEntry(device, id, 1000, { amount: cents as MinorUnits });

interface Open {
  /** `x` has the question open; `y` has not seen it. */
  x: Device;
  y: Device;
  /** `y`'s data as it stood before `x` got its last items. */
  backup: Awaited<ReturnType<typeof backupOf>>;
  restored: Record<string, number>;
  held: Record<string, number>;
}

async function rentThenExtra() {
  const y = await world.device();
  await add(y, 'rent', 1100);
  await y.quiet();
  const backup = await backupOf(y);
  await add(y, 'extra', 1400);
  await y.quiet();
  return { y, backup, restored: { rent: 1100 } };
}

/** A file of a later app, made from `x`'s, under "Phone". */
async function newerVersion(): Promise<Open> {
  const base = await rentThenExtra();
  const x = await world.device();
  const name = await ownFileName(x);
  const file = world.drive.files().find((one) => one.name === name);
  if (!file) throw new Error(`no file ${name}`);
  const envelope = JSON.parse(await rewritten(file.text, (data) => data)) as {
    migrations: string[];
  };
  envelope.migrations.push('0999-later');
  world.drive.seed('v1-device-other.json', JSON.stringify(envelope), {
    ...file.properties,
    deviceName: 'Phone',
  });
  await x.check();
  return { ...base, x, held: { rent: 1100, extra: 1400 } };
}

const currency = (device: Device, id: string, exponent: number, at: number) =>
  saveCurrency(
    {
      transaction: async (statements) => {
        await device.save(
          `entry:${id}`,
          statements.map((one) => ({
            ...one,
            params: one.params?.map((value) => (value === 'cc-1' ? id : value)) ?? [],
          })),
        );
      },
    },
    'XYZ',
    exponent,
    at,
  );

async function currencyClash(): Promise<Open> {
  const y = await world.device();
  await add(y, 'rent', 1100);
  await y.quiet();
  const backup = await backupOf(y);
  const x = await world.device();
  await behindBack(x, async () => {
    await currency(x, 'cc-x', 3, 5000);
    await add(x, 'mine', 1300);
    await x.quiet();
    await currency(y, 'cc-y', 2, 6000);
    await add(y, 'extra', 1400);
    await y.quiet();
  });
  await x.check();
  return { x, y, backup, restored: { rent: 1100 }, held: { rent: 1100, mine: 1300 } };
}

async function brake(): Promise<Open> {
  const { a: y, b: x } = await removedElsewhere(world, 22, 21);
  const backup = await backupOf(y);
  await add(y, 'extra', 1400);
  await y.quiet();
  await x.check();
  return { x, y, backup, restored: { e022: 1022 }, held: numberedItems(22) };
}

const QUESTIONS = [
  ['newer-version', newerVersion],
  ['currency-clash', currencyClash],
  ['brake', brake],
] as const;

describe.each(QUESTIONS)('§9 while %s is open', (kind, open) => {
  it('another Device restores: this one takes over', async () => {
    const { x, y, backup, restored, held } = await open();
    expect(noticeKinds(x)).toEqual([kind]);
    expect(await amountsOf(x)).toEqual(held);
    const old = copyIds(world);

    expect(await restoreOn(y, backup)).toMatchObject({ ok: true });
    await x.check();

    for (const device of [x, y]) {
      expect(await amountsOf(device)).toEqual(restored);
      const file = (await uploaded(world.drive, device)).entries.map((row) => [row.id, row.amount]);
      expect(Object.fromEntries(file)).toEqual(restored);
    }
    expect(await holdings(x)).toEqual(await holdings(y));
    expect(noticeKinds(x)).toContain('restored');
    expect(noticeKinds(x)).not.toContain(kind);
    const mine = copiesSince(world, old).filter((one) => one.properties.reason === 'take-over');
    expect(mine.map((one) => copyAmounts(one.text))).toEqual([held]);
    expect((await standingOf(world, x)).place.epoch).toBe(1);
  });

  it('another Device erases: this one says erased and keeps its data', async () => {
    const { x, y, held } = await open();
    expect(noticeKinds(x)).toEqual([kind]);
    const before = await holdings(x);

    expect((await y.database.sync.eraseAll()).kind).toMatch(/^(done|waiting)$/);
    await y.quiet();
    const sent = x.net.sent.length;
    await x.check();
    await x.check();

    expect(noticeKinds(x)).toContain('erased');
    expect(await amountsOf(x)).toEqual(held);
    expect(await holdings(x)).toEqual(before);
    expect(x.net.sent.slice(sent).filter((one) => ['create', 'update'].includes(one.op))).toEqual(
      [],
    );
    expect(deviceFiles(world.drive)).toEqual([]);
    expect(safetyFiles(world.drive)).toEqual([]);
  });
});
