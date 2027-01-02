/** Devices with the old 12 or the full list of Categories, and what a person does with them. */
import { expect } from 'vitest';

import { type CategoryId, type CurrencyCode, utcMillis } from '@/domain';
import type { BackupCategoryRow } from '@/domain/snapshot/backup-schema';
import { categoryFaults, readyMadeRows } from '@/domain/sync/__tests__/helpers/ready-made-rows';

import type { Statement } from '../../client/db-client';
import { listCategories } from '../../repositories/categories-repository';
import {
  deleteCategoryStatements,
  getCategoryDeleteTarget,
} from '../../repositories/category-delete-repository';
import { planRestoreGroup } from '../../repositories/recently-deleted-restore';
import { listSavedTitles } from '../../repositories/saved-titles-repository';
import { planAddSuggestedCategories } from '../../repositories/suggested-categories-repository';
import { firstRunSeed } from '../../testing/seeds';
import { holdings } from './sync-data';
import type { Device, DeviceOptions, World } from './sync-devices';
import { noticeKinds } from './sync-scenarios';

/** Stores the rows exactly as given. */
export const categoryRowsSeed = (rows: readonly BackupCategoryRow[]): Statement[] =>
  rows.map((row) => {
    const columns = Object.entries<string | number | null>({ ...row });
    return {
      sql: `INSERT INTO categories (${columns.map(([name]) => name).join(', ')})
        VALUES (${columns.map(() => '?').join(', ')})`,
      params: columns.map(([, value]) => value),
    };
  });

/**
 * Options of a Device set up with the full list, never touched: it does not wait for B4, which
 * brings the list to the real first run. A Device without them has the old 12.
 */
export const fullList = (seed: readonly Statement[] = [], at = 0): DeviceOptions => ({
  firstRun: false,
  seed: [
    ...firstRunSeed('CAD' as CurrencyCode).filter(({ sql }) => !sql.includes('INTO categories')),
    ...categoryRowsSeed(readyMadeRows(at)),
    ...seed,
  ],
});

/** A person's change of a Category, stamped `at`. */
export const changeCategory = (
  device: Device,
  id: string,
  change: Partial<Omit<BackupCategoryRow, 'id' | 'created_at' | 'updated_at'>>,
  at: number,
) => {
  const columns = Object.entries(change);
  return device.save('category:change', [
    {
      sql: `UPDATE categories SET ${columns.map(([name]) => `${name} = ?`).join(', ')},
        updated_at = ? WHERE id = ?`,
      params: [...columns.map(([, value]) => value), at, id],
    },
  ]);
};

/** Deletes each one as the app does, a main Category with its Subcategories; its group is `g-<id>`. */
export async function deleteCategories(device: Device, ids: readonly string[], at: number) {
  const { client } = device.database;
  for (const id of ids) {
    const all = await listCategories(client);
    const category = all.find((row) => row.id === id);
    if (!category) throw new Error(`no category ${id}`);
    const target = await getCategoryDeleteTarget(
      client,
      category,
      all,
      await listSavedTitles(client),
    );
    await device.save(
      'category:delete',
      deleteCategoryStatements(target, utcMillis(at), `g-${id}`),
    );
  }
}

/** Undo of `deleteCategories` for these ids. */
export async function putBack(device: Device, ids: readonly string[], at: number) {
  for (const id of ids) {
    const plan = await planRestoreGroup(device.database.client, `g-${id}`, utcMillis(at));
    if (plan.restored === 0) throw new Error(`nothing put back for ${id}`);
    await device.save('category:restore', plan.statements);
  }
}

/** Adds ready-made Categories and Subcategories from "Suggested categories"; returns what was added. */
export async function addSuggested(
  device: Device,
  pick: { categories?: readonly string[]; subcategories?: readonly string[] },
  at: number,
) {
  const subcategoryIds = (pick.subcategories ?? []) as CategoryId[];
  const { statements, result } = await planAddSuggestedCategories(
    device.database.client,
    {
      hasBusinessBook: false,
      categoryIds: (pick.categories ?? []) as CategoryId[],
      subcategoryIds,
      customSubIds: Object.fromEntries(subcategoryIds.map((id) => [id, `own-${id}` as CategoryId])),
    },
    utcMillis(at),
  );
  await device.save('category:suggested', statements);
  return result;
}

/** Answers "Combine" when the joining Device is asked. */
export async function combineIfAsked(device: Device) {
  if (noticeKinds(device).includes('join-choice')) {
    expect(await device.database.sync.combine()).toEqual({ kind: 'done' });
    await device.quiet();
  }
}

/** A Device that joins: Sync starts, and a question Combine or Replace is answered with Combine. */
export async function joinWith(world: World, options?: DeviceOptions) {
  const device = await world.device(options);
  await combineIfAsked(device);
  return device;
}

export const categoryIds = async (device: Device) =>
  (await device.query<{ id: string }>('SELECT id FROM categories ORDER BY id')).map(
    (row) => row.id,
  );

export const categoryNamed = async (device: Device, id: string) =>
  (
    await device.query<{ name: string; parent_id: string | null; is_archived: number }>(
      `SELECT name, parent_id, is_archived FROM categories WHERE id = '${id}'`,
    )
  )[0];

/** What no join of plan §6 may change in an Entry, its Category and Subcategory included. */
export const moneyOf = (device: Device) =>
  device.query<{ id: string } & Record<string, string | number | null>>(
    `SELECT id, amount, currency, account_id, occurred_on, category_id, subcategory_id
      FROM entries ORDER BY id`,
  );

/** The check of plan §6 on a Device; empty when all is sound. */
export const faultsOn = async (device: Device) =>
  categoryFaults({
    categories: await device.query('SELECT id, parent_id FROM categories'),
    entries: await device.query('SELECT id, category_id, subcategory_id FROM entries'),
    saved_titles: await device.query('SELECT id, category_id, subcategory_id FROM saved_titles'),
    loans: await device.query('SELECT id, counted_category_id, interest_category_id FROM loans'),
  });

/**
 * After a join: all Devices hold the same, sound Categories, exactly the Entries of `money`, each
 * once and with what it had, and a second Sync changes nothing anywhere. `money` is `moneyOf` of
 * each Device before the join.
 */
export async function expectSoundJoin(
  world: World,
  devices: readonly Device[],
  money: readonly Awaited<ReturnType<typeof moneyOf>>[],
) {
  await world.settle();
  const byId = new Map(money.flat().map((row) => [row.id, row]));
  const expected = [...byId.values()].sort((x, y) => (x.id < y.id ? -1 : 1));
  const first = await Promise.all(devices.map(holdings));
  for (const [at, device] of devices.entries()) {
    expect(noticeKinds(device)).not.toContain('brake');
    expect(await faultsOn(device)).toEqual([]);
    expect(await moneyOf(device)).toEqual(expected);
    expect(first[at]).toEqual(first[0]);
  }
  await world.settle();
  expect(await Promise.all(devices.map(holdings))).toEqual(first);
}
