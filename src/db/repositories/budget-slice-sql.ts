import type { BreakdownSlice } from '@/domain';

import { PART_CATEGORY, PART_SUBCATEGORY } from './budget-side-sql';
import type { SqlFragment } from './sql-fragment';

/**
 * The Category a breakdown row stands for, over a part of `entries e`: the main Category (`IS ?` also reads
 * Uncategorised as `NULL`), and with a Subcategory only that Subcategory. Always `AND`ed with
 * `budgetCountWhere`, never a counting rule of its own.
 */
export function budgetSliceWhere(slice: BreakdownSlice): SqlFragment {
  if (slice.sub === 'all') return { sql: `${PART_CATEGORY} IS ?`, params: [slice.category] };
  return {
    sql: `${PART_CATEGORY} IS ? AND ${PART_SUBCATEGORY} = ?`,
    params: [slice.category, slice.sub],
  };
}
