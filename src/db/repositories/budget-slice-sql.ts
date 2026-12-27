import type { BreakdownSlice } from '@/domain';

import type { SqlFragment } from './sql-fragment';

/**
 * The Category a breakdown row stands for, over `entries e`: the main Category (`IS ?` also reads
 * Uncategorised as `NULL`), and with a Subcategory only that Subcategory. Always `AND`ed with
 * `budgetCountWhere`, never a counting rule of its own.
 */
export function budgetSliceWhere(slice: BreakdownSlice): SqlFragment {
  if (slice.sub === 'all') return { sql: 'e.category_id IS ?', params: [slice.category] };
  return {
    sql: 'e.category_id IS ? AND e.subcategory_id = ?',
    params: [slice.category, slice.sub],
  };
}
