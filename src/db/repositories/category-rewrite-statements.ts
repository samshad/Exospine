import type { CategoryId, CategoryRemap, PairRewrite, UtcMillis } from '@/domain';

import type { Statement } from '../client/db-client';
import { SET_STAMP } from './sql-fragment';

const REWRITTEN_TABLES = ['entries', 'saved_titles'] as const;

const columnOf = (column: 'category' | 'subcategory'): string =>
  column === 'category' ? 'category_id' : 'subcategory_id';

/**
 * A Loan names main Categories only, the counted and the interest one; it has no `category_id`
 * column.
 */
function loanCategoryStatements(from: CategoryId, to: CategoryId, now: UtcMillis): Statement[] {
  return ['counted_category_id', 'interest_category_id'].map((column) => ({
    sql: `UPDATE loans SET ${column} = ?, ${SET_STAMP} WHERE ${column} = ?`,
    params: [to, now, from],
  }));
}

/**
 * Rewrites the main and sub Category of every Entry and Saved Title that holds `rewrite.match`,
 * Closed Accounts' Entries included (ADR 0016).
 */
export function pairRewriteStatements(rewrite: PairRewrite, now: UtcMillis): Statement[] {
  const column = columnOf(rewrite.match.column);
  const statements = REWRITTEN_TABLES.map((table) => ({
    sql: `UPDATE ${table} SET category_id = ?, subcategory_id = ?,
        ${SET_STAMP}
      WHERE ${column} = ?`,
    params: [rewrite.to.categoryId, rewrite.to.subcategoryId, now, rewrite.match.id],
  }));
  if (rewrite.match.column !== 'category') return statements;
  return [...statements, ...loanCategoryStatements(rewrite.match.id, rewrite.to.categoryId, now)];
}

/** Points one Category column of every Entry and Saved Title from `remap.from` to `remap.to`. */
export function remapCategoryColumnStatements(remap: CategoryRemap, now: UtcMillis): Statement[] {
  const column = columnOf(remap.column);
  const statements = REWRITTEN_TABLES.map((table) => ({
    sql: `UPDATE ${table} SET ${column} = ?, ${SET_STAMP} WHERE ${column} = ?`,
    params: [remap.to, now, remap.from],
  }));
  if (remap.column !== 'category') return statements;
  return [...statements, ...loanCategoryStatements(remap.from, remap.to, now)];
}
