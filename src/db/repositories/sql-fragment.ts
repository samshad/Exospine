import { MAX_MINOR_UNITS, TOO_LARGE, type TotalAmount } from '@/domain';

import type { SqlValue, Statement } from '../client/db-client';

/** SQL text with its `?` values, so pieces can be joined in order. */
export interface SqlFragment {
  readonly sql: string;
  readonly params: readonly SqlValue[];
}

export function placeholders(count: number): string {
  return Array.from({ length: count }, () => '?').join(', ');
}

/** Joins fragments with `separator`, keeping their values in text order. */
export function joinFragments(parts: readonly SqlFragment[], separator: string): SqlFragment {
  return {
    sql: parts.map((p) => p.sql).join(separator),
    params: parts.flatMap((p) => p.params),
  };
}

/** The present fragments, each in parentheses, joined with AND; a null part is left out. */
export function wherePart(...parts: (SqlFragment | null)[]): SqlFragment {
  const present = parts.filter((p): p is SqlFragment => p !== null);
  return joinFragments(
    present.map((p) => ({ sql: `(${p.sql})`, params: p.params })),
    ' AND ',
  );
}

/**
 * The stamp rule's value, with one `?` for now: never behind the stored stamp, so a change made on
 * a Device with a slow clock still wins (docs/ARCHITECTURE.md; `nextStamp` in domain).
 */
export const NEXT_STAMP = 'MAX(?, updated_at + 1)';

/**
 * The stamp rule as a SET item. Written out, not built from `NEXT_STAMP`, so `stamp-rule.test.ts`
 * still sees `MAX(` right after the `updated_at` assignment.
 */
export const SET_STAMP = 'updated_at = MAX(?, updated_at + 1)';

/** Writes `values` into `columns` of one row and stamps it; the one UPDATE of a Budget, Goal or Tax Rate edit. */
export function updateRowStatement(
  table: string,
  columns: readonly string[],
  values: readonly SqlValue[],
  id: string,
  now: number,
): Statement {
  return {
    sql: `UPDATE ${table} SET ${columns.map((column) => `${column} = ?`).join(', ')}, ${SET_STAMP}
      WHERE id = ?`,
    params: [...values, now, id],
  };
}

/** Sets or clears the archive flag of one row and stamps it; the one archive write of a Budget or Goal. */
export function archiveFlagStatement(
  table: string,
  id: string,
  archived: boolean,
  now: number,
): Statement {
  return {
    sql: `UPDATE ${table} SET is_archived = ?, ${SET_STAMP} WHERE id = ?`,
    params: [archived ? 1 : 0, now, id],
  };
}

/** The stamp rule in an upsert of `table`: the incoming stamp, never behind the stored one. */
export function upsertStamp(table: string): string {
  return `updated_at = MAX(excluded.updated_at, ${table}.updated_at + 1)`;
}

/** Posted Entries only: the Account Balance and every total count these. With an alias, write `e.${POSTED}`. */
export const POSTED = "status = 'posted'";

/** Posted Entries only, on the `e` alias. */
export const POSTED_ONLY: SqlFragment = { sql: `e.${POSTED}`, params: [] };

/** Scheduled, waiting, Entries only. With an alias, write `e.${WAITING}`. */
export const WAITING = "status = 'scheduled'";

/** Scheduled (waiting) Entries only, on the `e` alias: Skipped rows never count. */
export const SCHEDULED: SqlFragment = { sql: `e.${WAITING}`, params: [] };

/** The date a waiting Entry is due: `due_on`, else `occurred_on` (the SQL twin of `dueDateOf`), on the `e` alias. */
export const DUE_DATE = 'COALESCE(e.due_on, e.occurred_on)';

const SPLIT = 67108864; // 2^26
const HI_GUARD = 34359738368; // 2^35

/**
 * A sum the user sees, safe past 2^53 - 1 and past int64 (#23). SQLite's SUM() throws "integer
 * overflow" past int64, and a float TOTAL() is not exact at the limit, so the sum is built from an
 * exact integer split at 2^26: x = hi * 2^26 + lo, with hi = x / 2^26 and lo = x % 2^26 (integer
 * division truncates toward zero and the remainder keeps the sign, so this holds for negatives).
 * Each |hi| <= 2^27 and |lo| < 2^26, so H = SUM(hi) and L = SUM(lo) cannot overflow below 2^36
 * rows. The guard is |H| <= 2^35: under it |H * 2^26| <= 2^61 and |L| < 2^62 (fewer than 2^36
 * rows), so T = H * 2^26 + L stays under 2^63 and is exact. Past the guard the sum is too large.
 * The alias is T while T is within ±MAX_MINOR_UNITS, else NULL; `alias_too_large` is the opposite
 * of that same condition (NULL with no rows, which `readSafeSum` reads as 0). SQLite does not
 * short-circuit AND, so T is also built past the guard; T is range-checked with BETWEEN, never
 * ABS(), because ABS() of exactly -2^63 throws. ABS(H) is safe: |H| < 2^63 always.
 */
export function safeSum(expr: string, alias: string): string {
  const hi = `SUM((${expr}) / ${String(SPLIT)})`;
  const lo = `SUM((${expr}) % ${String(SPLIT)})`;
  const total = `${hi} * ${String(SPLIT)} + ${lo}`;
  const inRange = `ABS(${hi}) <= ${String(HI_GUARD)} AND (${total}) BETWEEN -${String(MAX_MINOR_UNITS)} AND ${String(MAX_MINOR_UNITS)}`;
  return `CASE WHEN ${inRange} THEN ${total} END AS ${alias}, NOT (${inRange}) AS ${alias}_too_large`;
}

/** Reads a safeSum pair: too large, the exact sum, or 0 with no rows. */
export function readSafeSum(sum: number | null, tooLarge: number | null): TotalAmount {
  if (tooLarge === 1) return TOO_LARGE;
  return sum ?? 0;
}
