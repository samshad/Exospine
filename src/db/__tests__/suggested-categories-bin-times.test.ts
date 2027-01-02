// The times of a ready-made Category that was deleted and is there again.
import { describe, expect, it } from 'vitest';

import { type CategoryId, utcMillis } from '@/domain';

import { listCategories } from '../repositories/categories-repository';
import {
  deleteCategoryStatements,
  getCategoryDeleteTarget,
} from '../repositories/category-delete-repository';
import { planRestoreItem } from '../repositories/recently-deleted-restore';
import { listSavedTitles } from '../repositories/saved-titles-repository';
import { planAddSuggestedCategories } from '../repositories/suggested-categories-repository';
import type { Database } from '../startup/start-database';
import { writeBin } from '../testing/bin-fixture';
import { openEmpty, PETS, pickOf, VET } from './suggested-categories-bin-setup';

describe('R32, plan §8 "Stamp": a Device whose clock is behind', () => {
  const add = async ({ client }: Database, id: CategoryId, at: number) =>
    (await planAddSuggestedCategories(client, pickOf(id), utcMillis(at))).statements;
  const remove = async (database: Database, id: CategoryId, at: number) => {
    const all = await listCategories(database.client);
    const category = all.find((c) => c.id === id);
    if (!category) throw new Error(`no category ${id}`);
    const titles = await listSavedTitles(database.client);
    const target = await getCategoryDeleteTarget(database.client, category, all, titles);
    await writeBin(database, deleteCategoryStatements(target, utcMillis(at), `g${String(at)}`));
  };
  const times = async ({ client }: Database, id: CategoryId) =>
    (
      await client.query<{ created_at: number; updated_at: number }>(
        `SELECT created_at, updated_at FROM categories WHERE id = '${id}'`,
      )
    )[0];

  it.each([
    { what: 'Pets', id: PETS },
    { what: 'Vet', id: VET },
  ])('keeps $what, added or restored, changed after its newest delete', async ({ id }) => {
    const database = await openEmpty();
    if (id === VET) await writeBin(database, await add(database, PETS, 1000));
    await writeBin(database, await add(database, id, 2000));
    await remove(database, id, 9000);
    await writeBin(database, await add(database, id, 5000));
    expect(await times(database, id)).toEqual({ created_at: 5000, updated_at: 9001 });

    await remove(database, id, 20000);
    const plan = await planRestoreItem(database.client, `g9000:${id}`, utcMillis(5000));
    await writeBin(database, plan.statements);

    expect((await times(database, id))?.updated_at).toBeGreaterThan(20000);
  });
});
