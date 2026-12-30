/** Plan §9 and §3 (QB1): files from a newer version, damaged files, other names, currencies. */
import { afterEach, describe, expect, it, vi } from 'vitest';

import { MIGRATIONS } from '../schema/migrations';
import { saveCurrency } from '../testing/currency-fixture';
import {
  addEntry,
  deviceFiles,
  entries,
  entryIds,
  entryStatement,
  ownFileName,
  rewritten,
  uploaded,
  uploadedIds,
} from './helpers/sync-data';
import { createWorld, type Device } from './helpers/sync-devices';

/** A list of its own that a test may lengthen: "a start with an app that knows the version". */
vi.mock('../schema/migrations', async (original) => {
  const actual = await original<{ MIGRATIONS: readonly unknown[] }>();
  return { MIGRATIONS: [...actual.MIGRATIONS] };
});

const known = MIGRATIONS as unknown as { id: string; statements: string[] }[];
const builtIn = known.length;
const world = createWorld();
afterEach(() => {
  world.end();
  known.length = builtIn;
});

const fileNamed = (name: string) => {
  const file = world.drive.files().find((one) => one.name === name);
  if (!file) throw new Error(`no file ${name}`);
  return file;
};

/** Another Device's file, made from `from`'s, under `deviceName`. */
async function otherFile(from: Device, deviceName: string, text?: string, id = 'other') {
  const file = fileNamed(await ownFileName(from));
  return world.drive.seed(`v1-device-${id}.json`, text ?? file.text, {
    ...file.properties,
    deviceName,
  });
}

/**
 * The text of `from`'s file as a later app would write it, with one Entry more, `only-newer`, that
 * is in no other file.
 */
async function newerText(from: Device) {
  const file = fileNamed(await ownFileName(from));
  const text = await rewritten(file.text, (data) => ({
    ...data,
    entries: data.entries.flatMap((row) =>
      row.id === 'rent' ? [row, { ...row, id: 'only-newer', title: 'only-newer' }] : [row],
    ),
  }));
  const envelope = JSON.parse(text) as { migrations: string[] };
  return JSON.stringify({ ...envelope, migrations: [...envelope.migrations, '0999-later'] });
}

const writes = (device: Device, from: number) =>
  device.net.sent.slice(from).filter((one) => ['create', 'update', 'remove'].includes(one.op));

describe('§9 a file from a newer version', () => {
  it('stops everything, uploads included, until an app knows the version', async () => {
    const a = await world.device({ seed: [entryStatement('rent')] });
    const writer = await world.device();
    await addEntry(writer, 'from-later');
    await writer.quiet();
    await otherFile(a, 'Phone', await newerText(writer));
    writer.close();
    const before = a.net.sent.length;

    await a.check();
    await addEntry(a, 'coffee');
    await a.quiet();
    await a.check();

    expect(a.status().notices).toEqual([
      { kind: 'newer-version', found: 999, supported: 520, device: 'Phone' },
    ]);
    expect(writes(a, before)).toEqual([]);
    expect(await entryIds(a)).toEqual(['coffee', 'rent']);
    expect(await uploadedIds(world.drive, a)).toEqual(['rent']);
    expect(a.status().waiting).toBe(1);

    known.push({ id: '0999-later', statements: ['SELECT 1'] });
    await a.restart();
    await a.check();

    expect(a.status().notices).toEqual([]);
    const all = ['coffee', 'from-later', 'only-newer', 'rent'];
    expect(await entryIds(a)).toEqual(all);
    expect(await uploadedIds(world.drive, a)).toEqual(all);
    expect(a.status()).toMatchObject({ waiting: 0, activity: 'up-to-date' });
  });
});

describe('§9 damaged and foreign files', () => {
  it.each([
    ['that is not JSON', () => 'not json at all'],
    [
      'with an altered value under its old checksum',
      (text: string) => {
        const envelope = JSON.parse(text) as { data: { entries: Record<string, unknown>[] } };
        for (const row of envelope.data.entries) {
          Object.assign(row, { amount: 999_999, updated_at: 9000 });
        }
        return JSON.stringify(envelope);
      },
    ],
  ])('skips a file %s, names its Device, and goes on with the rest', async (_, damage) => {
    const a = await world.device({ seed: [entryStatement('rent')] });
    const good = fileNamed(await ownFileName(a)).text;
    // Listed before the file of `b`, so that going on past it is what brings `tea` to `a`.
    await otherFile(a, 'Old phone', damage(good));
    const b = await world.device();
    await addEntry(b, 'tea');
    await b.quiet();
    await a.check();

    for (const device of [a, b]) {
      expect(device.status().damaged).toEqual(['Old phone']);
      expect(await entries(device)).toEqual([
        { id: 'rent', title: 'rent', amount: 1200 },
        { id: 'tea', title: 'tea', amount: 1200 },
      ]);
    }
    const rows = (await uploaded(world.drive, a)).entries;
    expect(rows.map((row) => row.amount)).toEqual([1200, 1200]);
  });

  it('replaces its own damaged file at the next upload, losing nothing', async () => {
    const a = await world.device({ seed: [entryStatement('rent')] });
    const file = fileNamed(await ownFileName(a));
    await world.drive.update(file.id, {}, '{"cut off');

    await addEntry(a, 'coffee');
    await a.quiet();
    await a.check();

    expect(deviceFiles(world.drive)).toHaveLength(1);
    expect(await uploadedIds(world.drive, a)).toEqual(['coffee', 'rent']);
    expect(await entryIds(a)).toEqual(['coffee', 'rent']);
    expect(a.status()).toMatchObject({ waiting: 0, damaged: [] });
  });

  it('leaves v1-mcp-inbox-1.json alone', async () => {
    world.drive.seed('v1-mcp-inbox-1.json', '{"inbox":[]}');
    const a = await world.device({ seed: [entryStatement('rent')] });
    const b = await world.device();
    await addEntry(b, 'coffee');
    await b.quiet();
    await world.settle();

    expect(fileNamed('v1-mcp-inbox-1.json').text).toBe('{"inbox":[]}');
    for (const device of [a, b]) {
      const touched = device.net.sent.filter((one) => one.name === 'v1-mcp-inbox-1.json');
      expect(touched).toEqual([]);
    }
    expect(await entryIds(a)).toEqual(['coffee', 'rent']);
  });
});

/** The dialog's save of a Custom Currency under `id`. */
const addCurrency = (device: Device, id: string, exponent: number, at: number) =>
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

const currencies = (device: Device) =>
  device.query('SELECT id, code, exponent FROM custom_currencies ORDER BY id');

describe('§9 currency-clash', () => {
  it('merges and uploads nothing, then goes on once the other Device has mended it', async () => {
    const a = await world.device({ seed: [entryStatement('rent')] });
    const b = await world.device();
    b.net.setOffline(true);
    await addCurrency(b, 'cc-b', 3, 5000);
    await addEntry(b, 'from-b');
    await b.quiet();
    await addCurrency(a, 'cc-a', 2, 6000);
    await addEntry(a, 'from-a');
    await a.quiet();

    b.net.setOffline(false);
    const before = b.net.sent.length;
    await b.check();
    await b.check();

    expect(b.status().notices).toMatchObject([{ kind: 'currency-clash', code: 'XYZ' }]);
    expect(writes(b, before)).toEqual([]);
    expect(await entryIds(b)).toEqual(['from-b', 'rent']);
    expect(await currencies(b)).toEqual([{ id: 'cc-b', code: 'XYZ', exponent: 3 }]);
    expect(await uploadedIds(world.drive, b)).toEqual(['rent']);

    await addCurrency(a, 'cc-a', 3, 7000);
    await a.quiet();
    await world.settle();

    expect(b.status().notices).toEqual([]);
    for (const device of [a, b]) {
      expect(await entryIds(device)).toEqual(['from-a', 'from-b', 'rent']);
      expect(await currencies(device)).toEqual([{ id: 'cc-a', code: 'XYZ', exponent: 3 }]);
    }
    expect(await uploadedIds(world.drive, b)).toEqual(['from-a', 'from-b', 'rent']);
  });
});
