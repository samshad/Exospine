import type {
  CategoryMonthGroup,
  CivilDate,
  DayTotalsGroup,
  EntryFilter,
  MonthTotalsGroup,
  TaxTotalsGroup,
  TotalsGroup,
} from '@/domain';
import { parseCivilDate } from '@/domain';

import type { ReadClient } from '../client/db-client';
import { ENTRY_BOOK_SQL } from './book-scope-sql';
import { COUNTED_AMOUNT_SQL } from './counted-amount-sql';
import {
  type FilterSqlContext,
  filterWhere,
  STANDARD_ONLY,
  type TotalsOptions,
} from './entry-filter-sql';
import {
  DUE_DATE,
  POSTED_ONLY,
  safeSum,
  SCHEDULED,
  type SqlFragment,
  wherePart,
} from './sql-fragment';
import { ENTRY_HAS_TAX_SQL, FINANCED_START_SQL } from './report-narrowing-sql';
import { readTotalsRow, type TotalRow, type TotalsRead } from './totals-row';

/** How a totals read splits its sums besides currency, kind, Category Kind and Direction. */
type TotalsSplit = 'none' | 'day' | 'month' | 'month-category' | 'breakdown';

interface SplitColumns {
  readonly select: string;
  readonly groupBy: string;
}

const MONTH_OF = "substr(e.occurred_on, 1, 7) || '-01'";

/** What one row adds to a tax sum: 0 unless it has tax. */
const TAX_OF_ROW = `CASE WHEN ${ENTRY_HAS_TAX_SQL} THEN MAX(COALESCE(e.tax_amount, 0), 0) ELSE 0 END`;

/**
 * A financed start gives its tax only, as an expense under the Loan's counted Category (`fc`, joined
 * for these rows alone): its amount counts as 0.
 */
const FINANCED = 'fl.id IS NOT NULL';
const FINANCED_JOINS = `LEFT JOIN loans fl ON fl.id = e.loan_id AND ${FINANCED_START_SQL}
  LEFT JOIN categories fc ON fc.id = fl.counted_category_id`;
/** What one row adds to the amount sum: its counted amount, or with `'full'` all that moved. */
const amountOfRow = (amounts: TotalsOptions['amounts']): string =>
  `CASE WHEN ${FINANCED} THEN 0 ELSE ${amounts === 'full' ? 'e.amount' : COUNTED_AMOUNT_SQL} END`;
const CATEGORY_KIND_OF_ROW = `CASE WHEN ${FINANCED} THEN 'expense' ELSE c.kind END`;
const CATEGORY_OF_ROW = `CASE WHEN ${FINANCED} THEN COALESCE(fc.parent_id, fc.id) ELSE e.category_id END`;
const SUBCATEGORY_OF_ROW = `CASE WHEN ${FINANCED}
  THEN CASE WHEN fc.parent_id IS NOT NULL THEN fc.id END ELSE e.subcategory_id END`;

const BREAKDOWN_GROUP_BY = [
  MONTH_OF,
  CATEGORY_OF_ROW,
  SUBCATEGORY_OF_ROW,
  'e.account_id',
  ENTRY_BOOK_SQL,
  'e.tax_label',
  'e.tax_rate',
  ENTRY_HAS_TAX_SQL,
];

const SPLIT_COLUMNS: Readonly<Record<TotalsSplit, SplitColumns>> = {
  none: { select: '', groupBy: '' },
  day: { select: ', e.occurred_on AS day', groupBy: ', e.occurred_on' },
  month: { select: `, ${MONTH_OF} AS month`, groupBy: `, ${MONTH_OF}` },
  'month-category': {
    select: `, ${MONTH_OF} AS month, ${CATEGORY_OF_ROW} AS category_id,
      ${SUBCATEGORY_OF_ROW} AS subcategory_id, COUNT(*) AS entry_count`,
    groupBy: `, ${MONTH_OF}, ${CATEGORY_OF_ROW}, ${SUBCATEGORY_OF_ROW}`,
  },
  breakdown: {
    select: `, ${MONTH_OF} AS month, ${CATEGORY_OF_ROW} AS category_id,
      ${SUBCATEGORY_OF_ROW} AS subcategory_id, e.account_id AS account_id,
      ${ENTRY_BOOK_SQL} AS book_id, e.tax_label AS tax_label, e.tax_rate AS tax_rate,
      ${ENTRY_HAS_TAX_SQL} AS has_tax, COUNT(*) AS entry_count`,
    groupBy: `, ${BREAKDOWN_GROUP_BY.join(', ')}`,
  },
};

/** One sum per currency, kind, Category Kind and Direction over every match, for `filteredTotals` and `preTaxTotals`. */
export async function filteredTotalGroups(
  client: ReadClient,
  f: EntryFilter,
  ctx: FilterSqlContext,
  options: TotalsOptions = {},
): Promise<TotalsGroup[]> {
  const rows = await groupedTotals(client, f, ctx, options, 'none');
  return rows.map((row) => row.group);
}

/** The same sums split by the day they happened on, for the daily cash-flow read. */
export async function filteredDayTotalGroups(
  client: ReadClient,
  f: EntryFilter,
  ctx: FilterSqlContext,
  options: TotalsOptions = {},
): Promise<DayTotalsGroup[]> {
  const rows = await groupedTotals(client, f, ctx, options, 'day');
  return rows.flatMap(({ group, day }) => (day === null ? [] : [{ ...group, day }]));
}

/** The same sums split by month (`month` is its first day), for the Account Year read. */
export async function filteredMonthTotalGroups(
  client: ReadClient,
  f: EntryFilter,
  ctx: FilterSqlContext,
  options: TotalsOptions = {},
): Promise<MonthTotalsGroup[]> {
  const rows = await groupedTotals(client, f, ctx, options, 'month');
  return rows.flatMap(({ group, month }) => (month === null ? [] : [{ ...group, month }]));
}

/** Posted sums split by month, Category and Subcategory, with the Entry count, for the Category report. */
export async function filteredCategoryMonthGroups(
  client: ReadClient,
  f: EntryFilter,
  ctx: FilterSqlContext,
): Promise<CategoryMonthGroup[]> {
  const rows = await groupedTotals(client, f, ctx, {}, 'month-category');
  return rows.flatMap(({ group, month, categoryId, subcategoryId, count }) =>
    month === null ? [] : [{ ...group, month, categoryId, subcategoryId, count }],
  );
}

/**
 * Posted sums split by month, Category, Subcategory, Account, Book and tax, with the Entry count,
 * for a report's Breakdown and the Tax Report.
 */
export async function filteredBreakdownGroups(
  client: ReadClient,
  f: EntryFilter,
  ctx: FilterSqlContext,
): Promise<TaxTotalsGroup[]> {
  const rows = await groupedTotals(client, f, ctx, {}, 'breakdown');
  return rows.flatMap(
    ({
      group,
      month,
      categoryId,
      subcategoryId,
      accountId,
      bookId,
      taxLabel,
      taxRate,
      hasTax,
      count,
    }) =>
      month === null || bookId === null
        ? []
        : [
            {
              ...group,
              month,
              categoryId,
              subcategoryId,
              accountId,
              bookId,
              taxLabel,
              taxRate,
              hasTax,
              count,
            },
          ],
  );
}

/** The first and last Posted date of the matches. */
export interface PostedSpan {
  readonly first: CivilDate;
  readonly last: CivilDate;
}

/**
 * The dates of the first and the last Posted match in one read, or null when there is none. `extra`
 * narrows the matches further.
 */
export async function postedSpan(
  client: ReadClient,
  f: EntryFilter,
  ctx: FilterSqlContext,
  extra: SqlFragment | null = null,
): Promise<PostedSpan | null> {
  const { joins, where } = filterWhere(f, ctx);
  const condition = wherePart(POSTED_ONLY, extra, where);
  const rows = await client.query<{ first: string | null; last: string | null }>(
    `SELECT MIN(e.occurred_on) AS first, MAX(e.occurred_on) AS last
      FROM entries e ${joins} WHERE ${condition.sql}`,
    [...condition.params],
  );
  const first = parseCivilDate(rows[0]?.first ?? '');
  const last = parseCivilDate(rows[0]?.last ?? '');
  return first.ok && last.ok ? { first: first.value, last: last.value } : null;
}

/** The date of the first Posted Standard Entry that matches, or null when there is none. */
export async function firstPostedOn(
  client: ReadClient,
  f: EntryFilter,
  ctx: FilterSqlContext,
): Promise<CivilDate | null> {
  return (await postedSpan(client, f, ctx, STANDARD_ONLY))?.first ?? null;
}

/**
 * The status condition of a totals read: Posted, every status, or Scheduled rows bounded by Due
 * date. Only Standard Entries wait: no Transfers, loan rows or Corrections.
 */
function statusParts({ postedOnly, waitingDue }: TotalsOptions): (SqlFragment | null)[] {
  if (waitingDue === undefined) return [postedOnly === false ? null : POSTED_ONLY];
  const { from, to } = waitingDue;
  return [
    SCHEDULED,
    STANDARD_ONLY,
    from === null ? null : { sql: `${DUE_DATE} >= ?`, params: [from] },
    to === null ? null : { sql: `${DUE_DATE} <= ?`, params: [to] },
  ];
}

/** The only totals SELECT; `split` adds its columns to the select and the GROUP BY. */
async function groupedTotals(
  client: ReadClient,
  f: EntryFilter,
  ctx: FilterSqlContext,
  options: TotalsOptions,
  split: TotalsSplit,
): Promise<TotalsRead[]> {
  const { joins, where: filtered } = filterWhere(f, ctx);
  const condition = wherePart(...statusParts(options), filtered);
  const columns = SPLIT_COLUMNS[split];
  const sql = `SELECT e.currency AS currency, e.kind AS kind, ${CATEGORY_KIND_OF_ROW} AS category_kind,
      e.direction AS direction, ${safeSum(amountOfRow(options.amounts), 'total')},
      ${safeSum(TAX_OF_ROW, 'tax')}, ${FINANCED} AS purchase_tax${columns.select}
    FROM entries e ${joins} ${FINANCED_JOINS} WHERE ${condition.sql}
    GROUP BY e.currency, e.kind, ${CATEGORY_KIND_OF_ROW}, e.direction, ${FINANCED}${columns.groupBy}
    ORDER BY MIN(e.rowid)`;
  const rows = await client.query<TotalRow>(sql, [...condition.params]);
  return rows.flatMap(readTotalsRow);
}
