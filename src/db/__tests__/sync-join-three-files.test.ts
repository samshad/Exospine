/** R36, plan §6: the first join when Drive holds several files, and own and ready-made Categories are mixed. */
import { afterEach, describe, expect, it } from 'vitest';

import type { CategoryId, MinorUnits } from '@/domain';
import { categoryRow } from '@/domain/sync/__tests__/helpers/rows';

import {
  categoryIds,
  categoryRowsSeed,
  deleteCategories,
  expectSoundJoin,
  fullList,
  moneyOf,
} from './helpers/sync-categories';
import { dataOf, deviceFiles, entryStatement, holdings, ownFileName } from './helpers/sync-data';
import { createWorld, type Device, type DeviceOptions } from './helpers/sync-devices';
import { noticeKinds } from './helpers/sync-scenarios';

const world = createWorld();
afterEach(() => {
  world.end();
});

const entry = (id: string, cents: number, category: string, sub: string | null = null) =>
  entryStatement(id, 1000, {
    amount: cents as MinorUnits,
    categoryId: category as CategoryId,
    subcategoryId: sub as CategoryId | null,
  });

/** As `joinWith`, but also reads the money of the joining Device before it joins. */
async function join(options: DeviceOptions) {
  const device = await world.device({ ...options, connect: false });
  const money = await moneyOf(device);
  await device.connect();
  if (noticeKinds(device).includes('join-choice')) {
    expect(await device.database.sync.combine()).toEqual({ kind: 'done' });
    await device.quiet();
  }
  return { device, money };
}

async function deleteOn(a: Device, ids: readonly string[]) {
  await deleteCategories(a, ids, 5000);
  await a.quiet();
  await a.check();
}

const petsOn = async (device: Device) =>
  (await categoryIds(device)).filter((id) => id.startsWith('cat-pets'));

const filed = (device: Device) =>
  device.query('SELECT id, amount, category_id, subcategory_id FROM entries ORDER BY id');

const named = (device: Device, id: string) =>
  device.query(`SELECT name, parent_id FROM categories WHERE id = '${id}'`);

const ownRow = (id: string, name: string, parent: string | null) =>
  categoryRowsSeed([
    categoryRow({ id, name, parent_id: parent, created_at: 2000, updated_at: 2000 }),
  ]);

describe('R36 several Drive files, one older than a deletion (plan §6)', () => {
  it.each([
    { files: 2, used: false },
    { files: 2, used: true },
    { files: 3, used: false },
    { files: 3, used: true },
  ])(
    'with $files Drive files, a deleted ready-made Category (used on the new Device: $used)',
    async ({ files, used }) => {
      const a = await world.device(fullList([entry('rent', 1100, 'cat-dining-out')]));
      const others = files === 3 ? [await world.device(fullList())] : [];
      const c = await world.device(fullList());
      const name = await ownFileName(c);
      c.close();
      await deleteOn(a, ['cat-pets']);
      const old = deviceFiles(world.drive).find((file) => file.name === name);
      expect(dataOf(old?.text ?? '').categories.map((row) => row.id)).toContain('cat-pets');
      const live = [a, ...others];
      const money = await Promise.all(live.map(moneyOf));

      const tea = used
        ? entry('tea', 1200, 'cat-pets', 'cat-pets-vet')
        : entry('tea', 1200, 'cat-dining-out');
      const b = await join(fullList([tea]));
      const pets = used ? ['cat-pets', 'cat-pets-vet'] : [];
      const teaRow = {
        id: 'tea',
        amount: 1200,
        category_id: used ? 'cat-pets' : 'cat-dining-out',
        subcategory_id: used ? 'cat-pets-vet' : null,
      };

      const expectJoined = async (devices: Device[]) => {
        await expectSoundJoin(world, devices, [...money, b.money]);
        for (const device of devices) {
          expect(await petsOn(device)).toEqual(pets);
          expect(await filed(device)).toContainEqual(teaRow);
        }
      };

      await expectJoined([...live, b.device]);
      await c.restart();
      await expectJoined([...live, b.device, c]);
    },
  );
});

describe('R36 own and ready-made Categories mixed, Drive deleted one (plan §6)', () => {
  it.each(['cat-pets', 'cat-pets-vet'])(
    'a used ready-made Subcategory moved under an own Category stays there (Drive deleted %s)',
    async (deleted) => {
      const a = await world.device(fullList([entry('rent', 1100, 'cat-dining-out')]));
      await deleteOn(a, [deleted]);
      const money = await moneyOf(a);

      const b = await join(
        fullList([
          ...ownRow('own-animals', 'Animals', null),
          {
            sql: `UPDATE categories SET parent_id = 'own-animals', updated_at = 3000
              WHERE id = 'cat-pets-vet'`,
            params: [],
          },
          entry('tea', 1200, 'own-animals', 'cat-pets-vet'),
        ]),
      );

      await expectSoundJoin(world, [a, b.device], [money, b.money]);
      for (const device of [a, b.device]) {
        expect(await named(device, 'cat-pets-vet')).toMatchObject([{ parent_id: 'own-animals' }]);
        expect(await named(device, 'own-animals')).toEqual([{ name: 'Animals', parent_id: null }]);
        expect(await filed(device)).toContainEqual({
          id: 'tea',
          amount: 1200,
          category_id: 'own-animals',
          subcategory_id: 'cat-pets-vet',
        });
      }
    },
  );

  it.each([
    { what: 'a used', used: true },
    { what: 'an unused', used: false },
  ])(
    '$what own Subcategory keeps its deleted ready-made Category on every Device',
    async ({ used }) => {
      const a = await world.device(fullList([entry('rent', 1100, 'cat-dining-out')]));
      const c = await world.device(fullList());
      c.close();
      await deleteOn(a, ['cat-pets']);
      const money = await moneyOf(a);

      const b = await join(
        fullList([
          ...ownRow('own-fish', 'Fish', 'cat-pets'),
          used ? entry('tea', 1200, 'cat-pets', 'own-fish') : entry('tea', 1200, 'cat-dining-out'),
        ]),
      );

      await expectSoundJoin(world, [a, b.device], [money, b.money]);
      await c.restart();
      await expectSoundJoin(world, [a, b.device, c], [money, b.money]);
      for (const device of [a, b.device, c]) {
        expect(await petsOn(device)).toEqual(['cat-pets']);
        expect(await named(device, 'own-fish')).toEqual([{ name: 'Fish', parent_id: 'cat-pets' }]);
      }
    },
  );
});

describe('R36 two Devices join one after the other (plan §6)', () => {
  const renamed = {
    sql: `UPDATE categories SET name = 'Animals', updated_at = 3000 WHERE id = 'cat-pets'`,
    params: [],
  };

  it.each(['first', 'second'])(
    'a name given on the %s to join, to a Category Drive does not have, stands everywhere',
    async (which) => {
      const a = await world.device({ seed: [entry('rent', 1100, 'cat-dining-out')] });
      const money = await moneyOf(a);
      const seeds = (own: string) => [
        entry(`tea-${own}`, 1200, 'cat-dining-out'),
        ...(which === own ? [renamed] : []),
      ];

      const b = await join(fullList(seeds('first')));
      const d = await join(fullList(seeds('second')));

      const all = [a, b.device, d.device];
      await expectSoundJoin(world, all, [money, b.money, d.money]);
      for (const device of all) {
        expect(await named(device, 'cat-pets')).toEqual([{ name: 'Animals', parent_id: null }]);
      }
    },
  );
});

describe('R36 the full list, the old 12 and a new Device with Entries (plan §6)', () => {
  it('shows each Category once and the three Entries to the cent', async () => {
    const a = await world.device(fullList());
    const c = await world.device();
    const money = [await moneyOf(a), await moneyOf(c)];

    const d = await join(
      fullList([
        entry('coffee', 1200, 'cat-dining-out'),
        entry('food', 750, 'cat-groceries'),
        entry('vet', 130000, 'cat-pets', 'cat-pets-vet'),
      ]),
    );

    await expectSoundJoin(world, [a, c, d.device], [...money, d.money]);
    for (const device of [a, c, d.device]) {
      expect(await categoryIds(device)).toHaveLength(272);
      expect(
        await device.query(`SELECT name FROM categories
          GROUP BY name, kind, parent_id HAVING COUNT(*) > 1`),
      ).toEqual([]);
      expect(await filed(device)).toEqual([
        { id: 'coffee', amount: 1200, category_id: 'cat-dining-out', subcategory_id: null },
        { id: 'food', amount: 750, category_id: 'cat-groceries', subcategory_id: null },
        { id: 'vet', amount: 130000, category_id: 'cat-pets', subcategory_id: 'cat-pets-vet' },
      ]);
    }
  });
});

describe('R36 a Reload right after the join (plan §6)', () => {
  it('changes nothing on any Device', async () => {
    const a = await world.device(fullList([entry('rent', 1100, 'cat-dining-out')]));
    await deleteOn(a, ['cat-pets']);
    const money = await moneyOf(a);
    const b = await join(fullList([entry('tea', 1200, 'cat-pets', 'cat-pets-vet')]));
    const joined = await holdings(b.device);

    await b.device.restart();

    expect(await holdings(b.device)).toEqual(joined);
    await expectSoundJoin(world, [a, b.device], [money, b.money]);
    const settled = await Promise.all([a, b.device].map(holdings));
    await b.device.restart();
    await world.settle();
    expect(await Promise.all([a, b.device].map(holdings))).toEqual(settled);
    expect(await petsOn(a)).toEqual(['cat-pets', 'cat-pets-vet']);
  });
});
