import type { CurrencyCode } from '../money/currency-code';
import type { CurrencyInfo } from '../money/currency-registry';
import type { TotalAmount } from '../money/total-amount';
import type {
  BreakdownBlock,
  BreakdownRowKey,
  ReportBreakdownRow,
} from '../reports/report-breakdown';
import type { CompareBlock } from '../reports/report-compare';
import { periodFilePart } from '../reports/report-file-name';
import { calendarSpanOf } from '../reports/report-span';
import type { BreakdownKey, TrendMode } from '../reports/report-state';
import { TOTAL_LINES, type ReportTotals, type TotalLine } from '../reports/report-totals';
import { trendLines, type TrendBlock } from '../reports/report-trend';
import { serializeCsvRows } from './csv-rfc4180';
import { csvTotal } from './summary-csv';

type Info = (code: CurrencyCode) => CurrencyInfo;

const snake = (text: string): string => text.replace(/-/g, '_');

/** The header names and the cell reader of some of the six figures, in their one order. */
const columnsOf = (
  lines: readonly TotalLine[],
): {
  readonly names: readonly string[];
  readonly read: (t: ReportTotals) => readonly TotalAmount[];
} => ({
  names: lines.map((l) => snake(l.line)),
  read: (t) => lines.map((l) => t[l.field]),
});

/** A date row key as `2026-03`, `2026-Q3` or `2026`; a name key as its screen label. */
function keyCell(key: BreakdownRowKey, label: (key: BreakdownRowKey) => string): string {
  switch (key.kind) {
    case 'month':
    case 'quarter':
    case 'year':
      return periodFilePart(calendarSpanOf(key.kind, key.from));
    default:
      return label(key);
  }
}

/**
 * The Breakdown file: per currency block (A to Z), one row per group in screen order, then one per
 * Then by group under it with its group cell repeated. Name cells are the screen label; Month,
 * Quarter and Year cells are `2026-03`, `2026-Q3`, `2026`; the tax columns only while Tax is on.
 */
export function encodeBreakdownCsv(
  blocks: readonly BreakdownBlock[],
  input: {
    readonly keys: { readonly groupBy: BreakdownKey; readonly thenBy: BreakdownKey | 'none' };
    readonly labels: (key: BreakdownRowKey) => string;
    readonly taxOn: boolean;
    readonly info: Info;
  },
): string {
  const { keys, labels, taxOn, info } = input;
  const thenOn = keys.thenBy !== 'none';
  const columns = columnsOf(TOTAL_LINES.filter((l) => taxOn || !l.tax));
  const headers = [
    'currency',
    snake(keys.groupBy),
    ...(thenOn ? [snake(keys.thenBy)] : []),
    ...columns.names,
  ];
  const rows: string[][] = [];
  for (const block of blocks) {
    const currency = info(block.currency);
    const line = (group: string, then: string | null, t: ReportTotals): string[] => [
      block.currency,
      group,
      ...(then === null ? [] : [then]),
      ...columns.read(t).map((amount) => csvTotal(amount, currency)),
    ];
    const add = (row: ReportBreakdownRow): void => {
      const group = keyCell(row.key, labels);
      rows.push(line(group, thenOn ? '' : null, row.totals));
      for (const child of row.children)
        rows.push(line(group, keyCell(child.key, labels), child.totals));
    };
    block.rows.forEach(add);
  }
  return serializeCsvRows(headers, rows);
}

/**
 * The Compare file (D38): one row per currency and line with A, B and A minus B. `aHeader` and
 * `bHeader` are the sides' file-name parts; the lines are the ones each block holds.
 */
export function encodeCompareCsv(
  blocks: readonly CompareBlock[],
  input: { readonly aHeader: string; readonly bHeader: string; readonly info: Info },
): string {
  const headers = ['currency', 'line', `a_${input.aHeader}`, `b_${input.bHeader}`, 'difference'];
  const rows = blocks.flatMap((block) => {
    const currency = input.info(block.currency);
    return block.lines.map((l) => [
      block.currency,
      snake(l.line),
      csvTotal(l.a, currency),
      csvTotal(l.b, currency),
      csvTotal(l.difference, currency),
    ]);
  });
  return serializeCsvRows(headers, rows);
}

const trendColumns = (mode: TrendMode): ReturnType<typeof columnsOf> => {
  const { bars, extra } = trendLines(mode);
  return columnsOf([...bars, ...extra]);
};

/** The Trend file: one row per bucket and currency, the columns of the chosen mode. */
export function encodeTrendCsv(
  blocks: readonly TrendBlock[],
  input: { readonly mode: TrendMode; readonly info: Info },
): string {
  const columns = trendColumns(input.mode);
  const headers = ['bucket_from', 'bucket_to', 'currency', ...columns.names];
  const rows = blocks.flatMap((block) => {
    const currency = input.info(block.currency);
    return block.points.map((point) => [
      point.bucket.from,
      point.bucket.to,
      block.currency,
      ...columns.read(point.totals).map((amount) => csvTotal(amount, currency)),
    ]);
  });
  return serializeCsvRows(headers, rows);
}
