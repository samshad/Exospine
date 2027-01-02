import type { ReadClient } from '../client/db-client';
import { FIRST_PRINCIPAL_OF_LOAN, WAITING_ROW } from './loan-statements';
import type { SqlFragment } from './sql-fragment';

/** The Account, Book, Category or Loan whose use is counted or guarded. */
export type UsageRef =
  | { accountId: string }
  | { bookId: string }
  | { categoryId: string }
  | { loanId: string }
  | { taxRateId: string };

/**
 * How many live Entries, live Budgets, live Loans and Recently Deleted items name the row (ADR
 * 0020). A Budget, Goal or Loan in Recently Deleted is a deleted item (02 lines 337, 355, 387,
 * 467), counted once in `deletedItems`, never as a deleted entry.
 */
export interface UsageCount {
  readonly entries: number;
  readonly budgets: number;
  readonly loans: number;
  readonly deletedItems: number;
}

/** SQL: the JSON id list `table.column` holds one `?`; a list that cannot be read names nothing. */
const listHas = (table: string, column: string): string =>
  `EXISTS (SELECT 1 FROM json_each(
        CASE WHEN json_valid(${table}.${column}) THEN ${table}.${column} ELSE '[]' END) WHERE value = ?)`;

/**
 * The kinds of use, as SQL conditions: on `entries`; on a live `budgets` row `b` (an Account in
 * its Account list, a Category in its include or exclude list, a Book as its Book); on a live
 * `loans` row `l` (its Account, Book or counted Category); on a `tax_filings` row `t` (a Book as
 * its Book); and on a `recently_deleted` row `r`,
 * with the Budget, Goal and Loan rows of those apart (`binNonEntries`, the deleted items that are
 * not deleted entries).
 */
function usageParts(ref: UsageRef): RefUsage & { binNonEntries: SqlFragment } {
  const parts = refUsage(ref);
  return {
    ...parts,
    binNonEntries: {
      sql: `r.item_type IN ('budget', 'goal', 'loan') AND (${parts.bin.sql})`,
      params: parts.bin.params,
    },
  };
}

/** A Recently Deleted item naming the row through one of its id lists `column`. */
const binListHas = (column: string, id: string): SqlFragment => ({
  sql: listHas('r', column),
  params: [id],
});

interface RefUsage {
  entries: SqlFragment;
  budgets: SqlFragment;
  loans: SqlFragment;
  taxFilings: SqlFragment;
  bin: SqlFragment;
}

/**
 * A Loan's use (plan §10 item 13): its Entries other than the first Principal row and the waiting
 * Installments (a Loan with only those is unused), and Recently Deleted items other than Entries
 * holding a row of it. A binned Entry of the Loan is not a use: the Loan joins it in Recently
 * Deleted, and restoring the Entry offers to restore both (or refuses once the Loan is gone for
 * good). No Budget or Loan names a Loan.
 */
function loanUsage(id: string): RefUsage {
  return {
    entries: {
      sql: `loan_id = ? AND NOT (${WAITING_ROW}) AND id IS NOT (${FIRST_PRINCIPAL_OF_LOAN})`,
      params: [id, id],
    },
    budgets: { sql: '0', params: [] },
    loans: { sql: '0', params: [] },
    taxFilings: { sql: '0', params: [] },
    bin: {
      sql: `r.item_type <> 'entry' AND EXISTS (SELECT 1 FROM json_each(
          CASE WHEN json_valid(r.rows_json) THEN json_extract(r.rows_json, '$.rows') END)
        WHERE json_extract(value, '$.loan_id') = ?)`,
      params: [id],
    },
  };
}

/**
 * A Tax Rate's use (plan rule 8): live Entries with that `tax_rate_id`, and every Recently Deleted
 * item whose stored `entries` rows name it (an Entry, Transfer, Goal or Loan item), so restoring
 * one never leaves it pointing at nothing. No Budget or Loan names a Tax Rate.
 */
function taxRateUsage(id: string): RefUsage {
  return {
    entries: { sql: 'tax_rate_id = ?', params: [id] },
    budgets: { sql: '0', params: [] },
    loans: { sql: '0', params: [] },
    taxFilings: { sql: '0', params: [] },
    bin: {
      sql: `EXISTS (SELECT 1 FROM json_each(
          CASE WHEN json_valid(r.rows_json) THEN json_extract(r.rows_json, '$.rows') END)
        WHERE json_extract(value, '$.tax_rate_id') = ?)`,
      params: [id],
    },
  };
}

/**
 * How one kind of ref is named: on `entries`, on a live Budget `b`, on a live Loan `l`, on a Tax
 * Filing `t`, and by a Recently Deleted item `r`.
 */
function refUsage(ref: UsageRef): RefUsage {
  if ('loanId' in ref) return loanUsage(ref.loanId);
  if ('taxRateId' in ref) return taxRateUsage(ref.taxRateId);
  if ('accountId' in ref) {
    const id = ref.accountId;
    return {
      entries: { sql: 'account_id = ?', params: [id] },
      budgets: { sql: listHas('b', 'account_ids'), params: [id] },
      loans: { sql: 'l.account_id = ?', params: [id] },
      taxFilings: { sql: '0', params: [] },
      bin: binListHas('account_ids', id),
    };
  }
  if ('bookId' in ref) {
    const id = ref.bookId;
    return {
      entries: { sql: 'book_id = ?', params: [id] },
      budgets: { sql: 'b.book_id = ?', params: [id] },
      loans: { sql: 'l.book_id = ?', params: [id] },
      taxFilings: { sql: 't.book_id = ?', params: [id] },
      bin: binListHas('book_ids', id),
    };
  }
  const id = ref.categoryId;
  return {
    // A Subcategory is named only by `subcategory_id`.
    entries: { sql: '(category_id = ? OR subcategory_id = ?)', params: [id, id] },
    budgets: {
      sql: `(${listHas('b', 'included_category_ids')} OR ${listHas('b', 'excluded_category_ids')})`,
      params: [id, id],
    },
    loans: { sql: '(l.counted_category_id = ? OR l.interest_category_id = ?)', params: [id, id] },
    taxFilings: { sql: '0', params: [] },
    bin: {
      sql: `r.item_type <> 'category' AND ${listHas('r', 'category_ids')}`,
      params: [id],
    },
  };
}

/** Live Entries, live Budgets, live Loans and Recently Deleted items (expired or not) that name the row: the usage every delete guard reads. */
export async function countUsage(client: ReadClient, ref: UsageRef): Promise<UsageCount> {
  const { entries, budgets, loans, bin } = usageParts(ref);
  const rows = await client.query<{
    entries: number;
    budgets: number;
    loans: number;
    deleted_items: number;
  }>(
    `SELECT (SELECT COUNT(*) FROM entries WHERE ${entries.sql}) AS entries,
      (SELECT COUNT(*) FROM budgets b WHERE ${budgets.sql}) AS budgets,
      (SELECT COUNT(*) FROM loans l WHERE ${loans.sql}) AS loans,
      (SELECT COUNT(*) FROM recently_deleted r WHERE ${bin.sql}) AS deleted_items`,
    [...entries.params, ...budgets.params, ...loans.params, ...bin.params],
  );
  return {
    entries: rows[0]?.entries ?? 0,
    budgets: rows[0]?.budgets ?? 0,
    loans: rows[0]?.loans ?? 0,
    deletedItems: rows[0]?.deleted_items ?? 0,
  };
}

/** How many of the Recently Deleted items counted by {@link countUsage} are Budgets, Goals or Loans (deleted items, not deleted entries). */
export async function countDeletedNonEntries(client: ReadClient, ref: UsageRef): Promise<number> {
  const { binNonEntries } = usageParts(ref);
  const rows = await client.query<{ n: number }>(
    `SELECT COUNT(*) AS n FROM recently_deleted r WHERE ${binNonEntries.sql}`,
    binNonEntries.params,
  );
  return rows[0]?.n ?? 0;
}

/** How many Tax Filings name the row; only a Book can be named by one. */
export async function countTaxFilings(client: ReadClient, ref: UsageRef): Promise<number> {
  const { taxFilings } = usageParts(ref);
  const rows = await client.query<{ n: number }>(
    `SELECT COUNT(*) AS n FROM tax_filings t WHERE ${taxFilings.sql}`,
    taxFilings.params,
  );
  return rows[0]?.n ?? 0;
}

/**
 * True in SQL while nothing counted by {@link countUsage} or {@link countTaxFilings} names the row.
 * The bin item `ownItemId` is left out: the delete that is writing it is not a use.
 */
export function unusedSql(ref: UsageRef, ownItemId: string): SqlFragment {
  const { entries, budgets, loans, taxFilings, bin } = usageParts(ref);
  return {
    sql: `NOT EXISTS (SELECT 1 FROM entries WHERE ${entries.sql})
      AND NOT EXISTS (SELECT 1 FROM budgets b WHERE ${budgets.sql})
      AND NOT EXISTS (SELECT 1 FROM loans l WHERE ${loans.sql})
      AND NOT EXISTS (SELECT 1 FROM tax_filings t WHERE ${taxFilings.sql})
      AND NOT EXISTS (SELECT 1 FROM recently_deleted r WHERE ${bin.sql} AND r.id <> ?)`,
    params: [
      ...entries.params,
      ...budgets.params,
      ...loans.params,
      ...taxFilings.params,
      ...bin.params,
      ownItemId,
    ],
  };
}
