/** R36, plan §6: ready-made Categories that Drive has deleted, and what a joining Device did. */
import { afterEach, describe, expect, it } from 'vitest';

import type { Statement } from '../client/db-client';
import * as sync from './helpers/sync-categories';
import { createWorld, type Device } from './helpers/sync-devices';
import { joinAfter, renamed, spent } from './helpers/sync-join-used';

const { categoryIds, expectSoundJoin, fullList } = sync;

const world = createWorld();
afterEach(() => {
  world.end();
});

/** `a` has the full list and has deleted Pets, with its 7 Subcategories, stamped 5000. */
async function petsDeletedInDrive() {
  const a = await world.device(fullList());
  await sync.deleteCategories(a, ['cat-pets'], 5000);
  await a.quiet();
  return a;
}

const petsOf = async (device: Device) =>
  (await categoryIds(device)).filter((id) => id.startsWith('cat-pets'));

describe('R36, plan §6: deleted in Drive', () => {
  it.each<{ here: string; seed: Statement[]; at: number; pets: string[] }>([
    { here: 'unused and unchanged: stays deleted', seed: [], at: 9000, pets: [] },
    {
      here: 'Vet used by an Entry: Pets and Vet stay, the other six stay deleted',
      seed: [spent('jab', 'cat-pets', 'cat-pets-vet')],
      at: 0,
      pets: ['cat-pets', 'cat-pets-vet'],
    },
    {
      here: 'Pets renamed after the delete: it stays',
      seed: [renamed('cat-pets', 'Animals', 9000)],
      at: 0,
      pets: ['cat-pets'],
    },
    {
      here: 'Pets renamed before the delete: it goes',
      seed: [renamed('cat-pets', 'Animals', 4000)],
      at: 0,
      pets: [],
    },
    {
      here: 'Vet renamed after the delete: Vet stays with Pets',
      seed: [renamed('cat-pets-vet', 'Animal doctor', 9000)],
      at: 0,
      pets: ['cat-pets', 'cat-pets-vet'],
    },
  ])('$here', async ({ seed, at, pets }) => {
    const a = await petsDeletedInDrive();
    const { b, money } = await joinAfter(world, fullList(seed, at));

    await expectSoundJoin(world, [a, b], [money]);
    expect(await petsOf(a)).toEqual(pets);
    expect(await petsOf(b)).toEqual(pets);
    expect(await categoryIds(a)).toHaveLength(264 + pets.length);
  });
});
