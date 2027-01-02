/** What a joining Device of `sync-join-used-categories` holds and does before it first looks at Drive. */
import { expect } from 'vitest';

import { type CategoryId, type Entry, type SavedReportId, utcMillis } from '@/domain';
import { EMPTY_REPORT_FILTER } from '@/domain/reports/report-filter';
import { CUSTOM_REPORT_STATE_VERSION, DEFAULT_VIEW_SETTINGS } from '@/domain/reports/report-state';
import { accountRow } from '@/domain/sync/__tests__/helpers/rows';

import type { Statement } from '../../client/db-client';
import { createSavedReportStatements } from '../../repositories/saved-reports-repository';
import { categoryIds, moneyOf } from './sync-categories';
import { entryStatement } from './sync-data';
import type { Device, DeviceOptions, World } from './sync-devices';
import { noticeKinds } from './sync-scenarios';

const OLD_12 = (
  'cat-groceries cat-dining-out cat-transport cat-housing cat-utilities cat-health ' +
  'cat-shopping cat-entertainment cat-other-expense cat-salary cat-business-income cat-other-income'
).split(' ');

/** The ids of the old 12 and these, sorted. */
export const old12And = (...more: string[]) => [...OLD_12, ...more].sort();

export const rows = (table: string, ...list: object[]): Statement[] =>
  list.map((row) => {
    const columns = Object.entries(row as Record<string, string | number | null>);
    return {
      sql: `INSERT INTO ${table} (${columns.map(([name]) => name).join(', ')})
        VALUES (${columns.map(() => '?').join(', ')})`,
      params: columns.map(([, value]) => value),
    };
  });

export const spent = (
  id: string,
  category: string,
  sub: string | null = null,
  over: Partial<Entry> = {},
) =>
  entryStatement(id, 1000, {
    categoryId: category as CategoryId,
    subcategoryId: sub as CategoryId | null,
    ...over,
  });

/** A second Account, in USD, for an Entry that is not from Cash in CAD. */
export const usdCard = rows(
  'accounts',
  accountRow({ id: 'usd-card', name: 'US card', currency: 'USD', is_default: 0 }),
);

export const renamed = (id: string, name: string, at: number): Statement => ({
  sql: 'UPDATE categories SET name = ?, updated_at = ? WHERE id = ?',
  params: [name, at, id],
});

/** `b` does `work` before it first looks at Drive; a question is answered with Combine. */
export async function joinAfter(
  world: World,
  options: DeviceOptions,
  work?: (b: Device) => Promise<unknown>,
) {
  const b = await world.device({ ...options, connect: false });
  await work?.(b);
  const money = await moneyOf(b);
  await b.connect();
  if (noticeKinds(b).includes('join-choice')) {
    expect(await b.database.sync.combine()).toEqual({ kind: 'done' });
    await b.quiet();
  }
  return { b, money };
}

export const pairs = (device: Device) =>
  device.query('SELECT id, category_id, subcategory_id FROM entries ORDER BY id');

export const doubleNames = (device: Device) =>
  device.query(
    'SELECT name, parent_id FROM categories GROUP BY name, parent_id, kind HAVING COUNT(*) > 1',
  );

export const both = async (a: Device, b: Device, ids: readonly string[]) => {
  expect(await categoryIds(a)).toEqual(ids);
  expect(await categoryIds(b)).toEqual(ids);
};

/** A Saved Report whose filter picks this Category, stored as the app stores it. */
export const reportOn = (category: string) =>
  createSavedReportStatements(
    {
      id: 'sr-1' as SavedReportId,
      name: 'Monthly',
      state: {
        version: CUSTOM_REPORT_STATE_VERSION,
        filter: { ...EMPTY_REPORT_FILTER, categoryIds: [category as CategoryId] },
        view: DEFAULT_VIEW_SETTINGS,
      },
      sortOrder: 0,
      createdAt: utcMillis(100),
      updatedAt: utcMillis(100),
    },
    utcMillis(100),
  );
