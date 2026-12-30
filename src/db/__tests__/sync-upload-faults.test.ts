/** Plan §9 and §6 (QB1): refused uploads, lost answers, two files of one name. */
import { afterEach, describe, expect, it } from 'vitest';

import {
  addEntry,
  deviceFiles,
  entryIds,
  entryStatement,
  ownFileName,
  rewritten,
  dataOf,
  uploadedIds,
} from './helpers/sync-data';
import { createWorld } from './helpers/sync-devices';

const world = createWorld();
afterEach(() => {
  world.end();
});

const ownFile = async (device: Parameters<typeof ownFileName>[0]) => {
  const name = await ownFileName(device);
  const file = world.drive.files().find((one) => one.name === name);
  if (!file) throw new Error('no own file');
  return file;
};

/** The row another Device's file would hold for an Entry. */
const rowOf = async (id: string) => {
  const other = await world.device({ connect: false });
  await other.save(`entry:${id}`, [entryStatement(id)]);
  const rows = await other.query(`SELECT * FROM entries WHERE id = '${id}'`);
  other.close();
  return rows[0];
};

describe('§9 a refused or lost upload', () => {
  it.each(['failed', 'full'] as const)(
    'a refused upload (%s) keeps the item waiting, then sends it once',
    async (fault) => {
      const a = await world.device();
      world.drive.failNext('update', fault);

      await addEntry(a, 'coffee');
      await a.quiet();
      expect(a.status()).toMatchObject({ waiting: 1, trouble: fault, activity: 'waiting' });
      expect(await uploadedIds(world.drive, a)).toEqual([]);
      expect(await entryIds(a)).toEqual(['coffee']);

      await a.check();
      expect(await uploadedIds(world.drive, a)).toEqual(['coffee']);
      expect(a.status()).toMatchObject({ waiting: 0, trouble: null, activity: 'up-to-date' });
    },
  );

  it('a lost answer to update: nothing is lost or doubled, and waiting ends at 0', async () => {
    const a = await world.device();
    world.drive.loseAnswer('update');

    await addEntry(a, 'coffee');
    await a.quiet();
    expect(a.status().waiting).toBe(1);
    await a.check();

    expect(deviceFiles(world.drive)).toHaveLength(1);
    expect(await uploadedIds(world.drive, a)).toEqual(['coffee']);
    expect(await entryIds(a)).toEqual(['coffee']);
    expect(a.status()).toMatchObject({ waiting: 0, activity: 'up-to-date', notices: [] });
  });

  it('a lost answer to create: the file is found again, not made twice', async () => {
    world.drive.loseAnswer('create');
    const a = await world.device({ seed: [entryStatement('rent')] });

    await a.check();

    expect(deviceFiles(world.drive)).toHaveLength(1);
    expect(await uploadedIds(world.drive, a)).toEqual(['rent']);
    expect(await entryIds(a)).toEqual(['rent']);
    expect(a.status()).toMatchObject({ waiting: 0, activity: 'up-to-date', notices: [] });
  });

  it('a Reload after a lost answer to update doubles nothing', async () => {
    const a = await world.device();
    a.net.cutAt('update', { done: true });

    await addEntry(a, 'coffee');
    await a.quiet();
    expect(a.dead).toBe(true);
    await a.restart();
    await a.check();

    expect(deviceFiles(world.drive)).toHaveLength(1);
    expect(await uploadedIds(world.drive, a)).toEqual(['coffee']);
    expect(await entryIds(a)).toEqual(['coffee']);
    expect(a.status().waiting).toBe(0);
  });

  it('two files with one name: the older one counts, the other goes after a good upload', async () => {
    const a = await world.device({ seed: [entryStatement('rent')] });
    const first = await ownFile(a);
    world.drive.seed(first.name, first.text, first.properties);

    const b = await world.device();
    expect(await entryIds(b)).toEqual(['rent']);

    await addEntry(a, 'coffee');
    await a.quiet();
    await a.check();

    const left = world.drive.files().filter((file) => file.name === first.name);
    expect(left.map((file) => file.id)).toEqual([first.id]);
    expect(await uploadedIds(world.drive, a)).toEqual(['coffee', 'rent']);
    expect(await entryIds(a)).toEqual(['coffee', 'rent']);
  });
});

describe('§9 own file changed by someone else', () => {
  it('is merged before the next upload, so what only it holds is not overwritten', async () => {
    const a = await world.device({ seed: [entryStatement('rent')] });
    const extra = await rowOf('from-copy');
    const file = await ownFile(a);
    const text = await rewritten(file.text, (data) => ({
      ...data,
      entries: [...data.entries, extra as unknown as (typeof data.entries)[number]],
    }));
    await world.drive.update(file.id, {}, text);

    await addEntry(a, 'coffee');
    await a.quiet();

    expect(await entryIds(a)).toEqual(['coffee', 'from-copy', 'rent']);
    expect(await uploadedIds(world.drive, a)).toEqual(['coffee', 'from-copy', 'rent']);
    expect(dataOf((await ownFile(a)).text).entries).toHaveLength(3);
  });
});
