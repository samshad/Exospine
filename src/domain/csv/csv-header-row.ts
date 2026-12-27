import { readCsvAmount } from './csv-amount';
import { parseCsvDate } from './csv-date';
import {
  AMOUNT_HEADERS,
  CREDIT_HEADERS,
  DATE_HEADERS,
  DEBIT_HEADERS,
  normalizeHeader,
} from './csv-header-names';
import type { CsvDelimiter } from './csv-rfc4180';

/** Banks put title rows above the header, some about 20 of them. */
const SEARCHED_ROWS = 30;

const DATE_NAMES: ReadonlySet<string> = new Set(DATE_HEADERS);
const AMOUNT_NAMES: ReadonlySet<string> = new Set([
  ...AMOUNT_HEADERS,
  ...DEBIT_HEADERS,
  ...CREDIT_HEADERS,
]);

export interface HeaderRow {
  /** Null when the file starts with its transactions. */
  readonly headerIndex: number | null;
  readonly delimiter: CsvDelimiter;
}

type Records = readonly (readonly string[])[];

/** One of the first rows, as one separator splits it. */
interface Row {
  readonly index: number;
  /** The cells that are not empty. */
  readonly filled: readonly string[];
  /** The columns, counted with the empty cells, that hold a date. */
  readonly dateColumns: readonly number[];
  /** One cell is a date and another an amount; two like `20260331`, which read as both, are dates. */
  readonly isTransaction: boolean;
  /** A cell holds a date, an amount or another value: a row of data, also when it cannot be read. */
  readonly isData: boolean;
  /** Two cells or more, and not a row of data. */
  readonly isText: boolean;
}

const isDate = (cell: string): boolean =>
  parseCsvDate(cell, 'DD/MM/YYYY').ok || parseCsvDate(cell, 'MM/DD/YYYY').ok;

const isAmount = (cell: string): boolean =>
  readCsvAmount(cell, { mapped: true }).ok ||
  readCsvAmount(cell, { mapped: true, decimalComma: true }).ok;

/** A cell with a digit in it and at least as many digits as letters, such as `32.13.2026`. */
function isValue(cell: string): boolean {
  const digits = cell.match(/\p{Nd}/gu)?.length ?? 0;
  return digits > 0 && digits >= (cell.match(/\p{L}/gu)?.length ?? 0);
}

function readRow(record: readonly string[], index: number): Row {
  const cells = record.map((c) => c.trim());
  const filled = cells.filter((c) => c !== '');
  const dateColumns = cells.flatMap((c, at) => (isDate(c) ? [at] : []));
  const amountColumns = cells.flatMap((c, at) => (isAmount(c) ? [at] : []));
  const both = dateColumns.filter((at) => amountColumns.includes(at)).length;
  const isData = filled.some(isValue) || dateColumns.length > 0 || amountColumns.length > 0;
  return {
    index,
    filled,
    dateColumns,
    isTransaction:
      dateColumns.length > 0 &&
      amountColumns.length > 0 &&
      (dateColumns.length > both || amountColumns.length > both),
    isData,
    isText: !isData && filled.length > 1,
  };
}

const firstRows = (records: Records): Row[] => records.slice(0, SEARCHED_ROWS).map(readRow);

const countTransactions = (rows: readonly Row[]): number =>
  rows.filter((row) => row.isTransaction).length;

/** The separator under which more of the first rows are transactions; null when none is one. */
function transactionSplit(comma: readonly Row[], semi: readonly Row[]) {
  const commas = countTransactions(comma);
  const semis = countTransactions(semi);
  if (commas === 0 && semis === 0) return null;
  const firstAt = (rows: readonly Row[]) => rows.findIndex((row) => row.isTransaction);
  const semiWins = semis > commas || (semis === commas && firstAt(semi) <= firstAt(comma));
  return semiWins
    ? { rows: semi, delimiter: ';' as const }
    : { rows: comma, delimiter: ',' as const };
}

/** The columns where at least half of these transactions have a date. */
function usualDateColumns(transactions: readonly Row[]): ReadonlySet<number> {
  const counts = new Map<number, number>();
  for (const column of transactions.flatMap((row) => row.dateColumns)) {
    counts.set(column, (counts.get(column) ?? 0) + 1);
  }
  return new Set([...counts].filter(([, n]) => n * 2 >= transactions.length).map(([at]) => at));
}

function hasKnownNames({ filled }: Row): boolean {
  const names = filled.map(normalizeHeader);
  return names.some((n) => DATE_NAMES.has(n)) && names.some((n) => AMOUNT_NAMES.has(n));
}

/**
 * Does a transaction stand above this row? A row above with its date in another column than the
 * dates below is a title, such as a balance line, but only when fewer such rows stand above than
 * transactions below. As many will do with known names, or when every transaction below fills
 * more cells than each of those rows.
 */
function standsBelowTransaction(rows: readonly Row[], at: number): boolean {
  const below = rows.slice(at + 1).filter((row) => row.isTransaction);
  const above = rows.slice(0, at).filter((row) => row.isTransaction);
  const columns = usualDateColumns(below);
  if (above.some((row) => row.dateColumns.some((c) => columns.has(c)))) return true;
  if (above.length === 0) return false;
  if (above.length !== below.length) return above.length > below.length;
  const row = rows[at];
  if (row && hasKnownNames(row)) return false;
  const widest = Math.max(...above.map((title) => title.filled.length));
  return below.some((transaction) => transaction.filled.length <= widest);
}

const knownHeader = (rows: readonly Row[]): Row | undefined =>
  rows.find((row, at) => hasKnownNames(row) && !standsBelowTransaction(rows, at));

/**
 * The lowest text row above the first transaction with at least as many filled cells as it; if
 * none has, the one with the most cells, on a tie the lowest. A row of data with that many cells
 * ends the search below a text row with that many: pending rows can stand above a second header.
 */
function textHeader(rows: readonly Row[]): Row | undefined {
  const texts = rows.filter((row, at) => row.isText && !standsBelowTransaction(rows, at));
  const lowest = texts[texts.length - 1];
  if (!lowest) return undefined;
  const first = rows.find((row) => row.isTransaction && row.index > lowest.index);
  const wanted = first?.filled.length ?? 0;
  const wide = texts.filter((row) => row.filled.length >= wanted);
  const end = rows.find(
    (row) => row.isData && row.filled.length >= wanted && row.index > (wide[0]?.index ?? 0),
  );
  const fromBelow = [...texts].reverse();
  return (
    wide.filter((row) => !end || row.index < end.index).pop() ??
    fromBelow.reduce((best, row) => (row.filled.length > best.filled.length ? row : best))
  );
}

/**
 * For a file whose first rows hold no transaction: the first row with over 3 cells, else any. A
 * row of data is no header, so the file then has none. A row of data with 3 cells ends the search
 * for over 3, so that no text row far down is taken for the header.
 */
function firstFilledRow(comma: Records, semi: Records): HeaderRow | null {
  const length = Math.max(comma.length, semi.length);
  for (const over of [3, 0]) {
    for (let i = 0; i < length; i++) {
      const commas = readRow(comma[i] ?? [], i);
      const semis = readRow(semi[i] ?? [], i);
      if (commas.filled.length > over || semis.filled.length > over) {
        const inSemi = semis.filled.length > commas.filled.length;
        const row = inSemi ? semis : commas;
        return {
          headerIndex: row.isData && !hasKnownNames(row) ? null : i,
          delimiter: inSemi ? ';' : ',',
        };
      }
      if ([commas, semis].some((row) => row.isData && row.filled.length === 3)) break;
    }
  }
  return null;
}

/** The header row and the separator of a file split both ways; null when every row is empty. */
export function findHeaderRow(comma: Records, semi: Records): HeaderRow | null {
  const commaRows = firstRows(comma);
  const semiRows = firstRows(semi);
  // Nothing stands above a first row with known names, so no text below can change its separator.
  if (commaRows[0] && hasKnownNames(commaRows[0])) return { headerIndex: 0, delimiter: ',' };
  if (semiRows[0] && hasKnownNames(semiRows[0])) return { headerIndex: 0, delimiter: ';' };
  const split = transactionSplit(commaRows, semiRows);

  if (!split) {
    const inSemi = knownHeader(semiRows);
    const inComma = knownHeader(commaRows);
    if (inSemi && (!inComma || inSemi.index < inComma.index)) {
      return { headerIndex: inSemi.index, delimiter: ';' };
    }
    if (inComma) return { headerIndex: inComma.index, delimiter: ',' };
    return firstFilledRow(comma, semi);
  }

  const header = knownHeader(split.rows) ?? textHeader(split.rows);
  return { headerIndex: header?.index ?? null, delimiter: split.delimiter };
}
