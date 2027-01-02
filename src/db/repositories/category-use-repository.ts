import type { CategoryHelp, CategoryId, CivilDate } from '@/domain';

import type { ReadClient } from '../client/db-client';
import { POSTED } from './sql-fragment';

/**
 * Which main Categories Entries name, and how often within `range`. It reads all Books: the first
 * choices follow the person, not one Book, and the numbers are never shown.
 */
export async function readCategoryUse(
  client: ReadClient,
  range: { readonly from: CivilDate; readonly to: CivilDate },
): Promise<Pick<CategoryHelp, 'recent' | 'everUsed'>> {
  const rows = await client.query<{ category_id: CategoryId; recent: number }>(
    `SELECT category_id, SUM(${POSTED} AND occurred_on BETWEEN ? AND ?) AS recent
       FROM entries WHERE category_id IS NOT NULL GROUP BY category_id`,
    [range.from, range.to],
  );
  return {
    recent: new Map(
      rows.filter((row) => row.recent > 0).map((row) => [row.category_id, row.recent]),
    ),
    everUsed: new Set(rows.map((row) => row.category_id)),
  };
}
