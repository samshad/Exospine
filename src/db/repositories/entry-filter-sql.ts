import {
  amountBounds,
  type Budget,
  type BookScope,
  type CurrencyCode,
  type CurrencyInfo,
  currencyInfoFor,
  type DateRange,
  DEFAULT_MARKS,
  EMPTY_FILTER,
  type EntryFilter,
  type EntryFilterType,
  type NumberMarks,
  parseSearch,
  type WaitingRange,
} from '@/domain';

import type { ReadClient } from '../client/db-client';
import { budgetSpanCountWhere } from './budget-count-sql';
import { scopeFragment } from './book-scope-sql';
import { searchFragment } from './entry-search-sql';
import {
  ENTRY_HAS_TAX_SQL,
  FINANCED_START_SQL,
  REPORT_CATEGORY_SQL,
  REPORT_SUBCATEGORY_SQL,
} from './report-narrowing-sql';
import { joinFragments, placeholders, type SqlFragment } from './sql-fragment';

/** What the SQL needs besides the filter: the Book scope and the currencies in the ledger. */
export interface FilterSqlContext {
  readonly scope: BookScope;
  /** The live Budgets a Budget choice reads; `scopeOnlyContext` has none. */
  readonly budgets: readonly Budget[];
  readonly info: (code: CurrencyCode) => CurrencyInfo;
  /** Every currency used by any Entry; Amount bounds and amount search apply per currency. */
  readonly currencies: readonly CurrencyCode[];
  readonly marks?: NumberMarks | undefined;
  /** One more condition every read adds last (a report's narrowing); none by default. */
  readonly extra?: SqlFragment | null | undefined;
  /** A report's read: the Side and Category choices find a financed start by its Loan's Category. */
  readonly loanCategory?: boolean;
}

/**
 * The context for queries that read no currency list: searches, Amount bounds and value sorts
 * are the only readers of `currencies`, and these queries use none of them.
 */
export function scopeOnlyContext(scope: BookScope): FilterSqlContext {
  return { scope, budgets: [], info: currencyInfoFor, currencies: [] };
}

/**
 * The switches of a filtered totals read: `postedOnly: false` reads every status; `waitingDue`
 * reads the Scheduled rows (never Skipped) whose Due date lies in the range, in place of the
 * Posted ones. `amounts: 'full'` sums all that moved, for a balance; the default `'counted'` sums
 * what each Entry adds to Income or Expense.
 */
export interface TotalsOptions {
  postedOnly?: boolean;
  waitingDue?: WaitingRange;
  amounts?: 'counted' | 'full';
}

/** A filtered read such as `filteredTotalGroups` (`filtered-totals.ts`): a filter, its context and the Posted-only switch. */
type FilteredRead<T> = (
  client: ReadClient,
  f: EntryFilter,
  ctx: FilterSqlContext,
  options: TotalsOptions,
) => Promise<T[]>;

/** A read of Posted Entries from `range.from` to `range.to`, both included, in the Book scope. */
type PostedRangeRead<T> = (client: ReadClient, range: DateRange, scope: BookScope) => Promise<T[]>;

/** Turns a filtered read into a Posted date-range read: no other narrowing, `scopeOnlyContext`. */
export function postedRangeRead<T>(read: FilteredRead<T>): PostedRangeRead<T> {
  return (client, range, scope) =>
    read(client, { ...EMPTY_FILTER, from: range.from, to: range.to }, scopeOnlyContext(scope), {
      postedOnly: true,
    });
}

export interface FilterSql {
  /** `LEFT JOIN`s the WHERE and the sort read; follow `FROM entries e`. */
  readonly joins: string;
  /** A condition (no `WHERE` keyword); `1` when nothing narrows. */
  readonly where: SqlFragment;
}

const BASE_JOINS = `LEFT JOIN accounts a ON a.id = e.account_id
  LEFT JOIN categories c ON c.id = e.category_id
  LEFT JOIN categories s ON s.id = e.subcategory_id`;

const PARTNER_JOINS = `LEFT JOIN entries p ON p.transfer_group = e.transfer_group AND p.id <> e.id
  LEFT JOIN accounts pa ON pa.id = p.account_id
  LEFT JOIN categories pc ON pc.id = p.category_id
  LEFT JOIN categories ps ON ps.id = p.subcategory_id`;

/** The `entries.kind` values each Entry type choice stands for. */
const TYPE_KINDS: Readonly<Record<EntryFilterType, readonly string[]>> = {
  normal: ['standard'],
  transfer: ['transfer'],
  'balance-correction': ['balance-correction'],
  loan: ['loan-principal', 'loan-payment', 'loan-forgiveness'],
  'tax-settlement': ['tax-settlement'],
};

function inList(column: string, values: readonly string[]): SqlFragment {
  return { sql: `${column} IN (${placeholders(values.length)})`, params: [...values] };
}

/** Any chosen id links the Entry; "No ..." adds the Entries with no link (a Goal or Loan column). */
function linkFragment(column: string, ids: readonly string[], none: boolean): SqlFragment | null {
  if (ids.length === 0 && !none) return null;
  const options: SqlFragment[] = [];
  if (ids.length > 0) options.push(inList(column, ids));
  if (none) options.push({ sql: `${column} IS NULL`, params: [] });
  const either = joinFragments(options, ' OR ');
  return { sql: `(${either.sql})`, params: either.params };
}

function categoryFragment(f: EntryFilter, ctx: FilterSqlContext): SqlFragment | null {
  if (f.categoryIds.length === 0) return null;
  const category = ctx.loanCategory === true ? REPORT_CATEGORY_SQL : 'e.category_id';
  const subcategory = ctx.loanCategory === true ? REPORT_SUBCATEGORY_SQL : 'e.subcategory_id';
  const listed = inList(category, f.categoryIds);
  if (f.notTheseCategories) {
    return { sql: `(${category} IS NULL OR NOT (${listed.sql}))`, params: listed.params };
  }
  const narrow = f.categoryIds.length === 1 && (f.subcategoryIds.length > 0 || f.noSubcategory);
  if (!narrow) return listed;
  const subs: SqlFragment[] = [];
  if (f.subcategoryIds.length > 0) subs.push(inList(subcategory, f.subcategoryIds));
  if (f.noSubcategory) subs.push({ sql: `${subcategory} IS NULL`, params: [] });
  const either = joinFragments(subs, ' OR ');
  return {
    sql: `(${listed.sql} AND (${either.sql}))`,
    params: [...listed.params, ...either.params],
  };
}

function amountFragments(f: EntryFilter, ctx: FilterSqlContext): SqlFragment[] {
  const bounds = amountBounds(
    f.minAmount,
    f.maxAmount,
    ctx.currencies,
    ctx.info,
    ctx.marks ?? DEFAULT_MARKS,
  );
  const out: SqlFragment[] = [];
  for (const [code, bound] of bounds) {
    if (bound.min === null && bound.max === null) continue;
    const conditions: string[] = [];
    const params: (string | number)[] = [code];
    if (bound.min !== null) {
      conditions.push('e.amount >= ?');
      params.push(bound.min);
    }
    if (bound.max !== null) {
      conditions.push('e.amount <= ?');
      params.push(bound.max);
    }
    out.push({ sql: `(e.currency <> ? OR (${conditions.join(' AND ')}))`, params });
  }
  return out;
}

/** Any chosen Budget counts the Entry; "No budget" adds the Entries no Budget counts. */
function budgetFragment(f: EntryFilter, ctx: FilterSqlContext): SqlFragment | null {
  if (f.budgetIds.length === 0 && !f.noBudget) return null;
  const { budgets } = ctx;
  const counts = (b: Budget): SqlFragment => {
    const w = budgetSpanCountWhere(b);
    return { sql: `(${w.sql})`, params: w.params };
  };
  const options = budgets.filter((b) => f.budgetIds.includes(b.id)).map(counts);
  if (f.noBudget) {
    const any = joinFragments(budgets.map(counts), ' OR ');
    options.push(
      budgets.length === 0
        ? { sql: '1', params: [] }
        : { sql: `NOT (${any.sql})`, params: any.params },
    );
  }
  if (options.length === 0) return { sql: '0', params: [] };
  const either = joinFragments(options, ' OR ');
  return { sql: `(${either.sql})`, params: either.params };
}

function sideFragment(f: EntryFilter, ctx: FilterSqlContext): SqlFragment | null {
  if (f.side === 'all') return null;
  const start = ctx.loanCategory === true && f.side === 'expense';
  const sql = start ? `(c.kind = ? OR ${FINANCED_START_SQL})` : 'c.kind = ?';
  return { sql, params: [f.side] };
}

/** The same rule as `entryMatchesFilter`, as SQL over `entries e` with the joins below. */
export function filterWhere(f: EntryFilter, ctx: FilterSqlContext): FilterSql {
  const terms = parseSearch(f.search, ctx.marks ?? DEFAULT_MARKS);
  const search = searchFragment(terms, ctx.currencies, ctx.info);
  const parts: (SqlFragment | null)[] = [
    scopeFragment(ctx.scope),
    f.from === null ? null : { sql: 'e.occurred_on >= ?', params: [f.from] },
    f.to === null ? null : { sql: 'e.occurred_on <= ?', params: [f.to] },
    sideFragment(f, ctx),
    f.directions.length === 0 ? null : inList('e.direction', f.directions),
    categoryFragment(f, ctx),
    ...amountFragments(f, ctx),
    f.accountIds.length === 0 ? null : inList('e.account_id', f.accountIds),
    budgetFragment(f, ctx),
    linkFragment('e.goal_id', f.goalIds, f.noGoal),
    linkFragment('e.loan_id', f.loanIds, f.noLoan),
    f.types.length === 0
      ? null
      : inList(
          'e.kind',
          f.types.flatMap((t) => TYPE_KINDS[t]),
        ),
    f.currencies.length === 0 ? null : inList('e.currency', f.currencies),
    f.taxedOnly ? { sql: ENTRY_HAS_TAX_SQL, params: [] } : null,
    search,
    ctx.extra ?? null,
  ];
  const present = parts.filter((p): p is SqlFragment => p !== null);
  return {
    joins: search === null ? BASE_JOINS : `${BASE_JOINS}\n  ${PARTNER_JOINS}`,
    where: present.length === 0 ? { sql: '1', params: [] } : joinFragments(present, ' AND '),
  };
}
