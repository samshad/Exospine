import type { Direction } from '../entries/entry-facts';
import { readCsvAmount } from './csv-amount';
import type { CsvDateFormat } from './csv-date';
import {
  AMOUNT_HEADERS,
  CREDIT_HEADERS,
  DATE_HEADERS,
  DEBIT_HEADERS,
  normalizeHeader,
} from './csv-header-names';
import { guessDecimalComma } from './csv-number-text';
import { parseBankDirection } from './csv-parse-helpers';
import type { ParsedCsvTable } from './csv-rfc4180';

export type CsvFormat = 'v1' | 'pre-v1' | 'bank';

// jscpd:ignore-start -- L7 type field list
export interface BankColumnMap {
  readonly dateColumn: string | null;
  readonly amountMode: 'single' | 'split';
  readonly amountColumn: string | null;
  readonly debitColumn: string | null;
  readonly creditColumn: string | null;
  readonly directionColumn: string | null;
  /** What an amount without a minus is in a single column with no Direction; null until answered. */
  readonly unsignedAs: Direction | null;
  readonly categoryColumn: string | null;
  readonly subcategoryColumn: string | null;
  readonly titleColumn: string | null;
  readonly noteColumn: string | null;
  readonly accountColumn: string | null;
  readonly currencyColumn: string | null;
  readonly decimalComma: boolean;
  readonly dateFormat: CsvDateFormat;
  // jscpd:ignore-end
}

export interface CsvDetectionResult {
  readonly format: CsvFormat;
  readonly bankMap: BankColumnMap;
}

function findHeader(headers: readonly string[], candidates: readonly string[]): string | null {
  for (const cand of candidates) {
    const found = headers.find((h) => normalizeHeader(h) === cand);
    if (found !== undefined) return found;
  }
  return null;
}

/** Any one of these names an old file. `type` is left out: old files have it, but so do many bank files. */
const PRE_V1_MARKERS = ['hst_rate', 'hst_amount', 'hst_manual', 'cad_value', 'paid'];

function columnCells(table: ParsedCsvTable, column: string | null): string[] {
  const at = column === null ? -1 : table.headers.indexOf(column);
  return at < 0 ? [] : table.rows.map((row) => row.cells[at] ?? '');
}

/** The values of a `type` column that are not blank, and how many of them are no direction. */
function typeWords(table: ParsedCsvTable) {
  const column = findHeader(table.headers, ['type']);
  const words = columnCells(table, column).filter((cell) => cell.trim() !== '');
  const others = words.filter((word) => !parseBankDirection(word).ok).length;
  return { column, words: words.length, others };
}

/** A row's amount: has it a minus? Brackets are one. 'marked' says its own CR or DR. */
type Sign = boolean | 'blank or zero' | 'unreadable' | 'marked';

function minusByRow(table: ParsedCsvTable, column: string | null, decimalComma: boolean): Sign[] {
  return columnCells(table, column).map((cell) => {
    if (cell.trim() === '') return 'blank or zero';
    const read = readCsvAmount(cell, { decimalComma, mapped: true });
    if (!read.ok) return 'unreadable';
    if (read.value.isZero) return 'blank or zero';
    return read.value.markedDirection ? 'marked' : read.value.isNegative;
  });
}

/** Is there a minus, and do "money out" and "money in" rows never share a sign? */
function signsTellApart(words: readonly string[], minus: readonly Sign[]): boolean {
  const rowsOf = (direction: Direction) =>
    words.flatMap((word, row) => {
      const read = parseBankDirection(word);
      return read.ok && read.value === direction ? [minus[row]] : [];
    });
  const signsOf = (direction: Direction) =>
    new Set(rowsOf(direction).filter((sign) => typeof sign === 'boolean'));
  const out = signsOf('outflow');
  const into = signsOf('inflow');
  return (
    ![...rowsOf('outflow'), ...rowsOf('inflow')].includes('unreadable') &&
    minus.includes(true) &&
    out.size < 2 &&
    into.size < 2 &&
    ![...out].some((sign) => into.has(sign))
  );
}

/**
 * The preselected answer: "Money in" when more amounts have a minus than not. Else none, as a card
 * statement has a few refunds among its purchases; none also when a `type` column is left unused.
 */
export function presetUnsignedAs(
  table: ParsedCsvTable,
  map: Pick<BankColumnMap, 'amountColumn' | 'decimalComma'>,
): Direction | null {
  if (typeWords(table).others > 0) return null;
  const signs = minusByRow(table, map.amountColumn, map.decimalComma);
  const count = (minus: boolean) => signs.filter((sign) => sign === minus).length;
  return count(true) > count(false) ? 'inflow' : null;
}

/**
 * The choice is offered for one amount column with no Direction column, unless every amount there
 * says its direction with CR or DR, zeros aside. An unreadable one keeps the choice: it may be in a
 * Custom Currency, which only the Import Check knows.
 */
export function asksUnsignedAs(map: BankColumnMap, table: ParsedCsvTable | null = null): boolean {
  if (map.amountMode !== 'single' || map.amountColumn === null || map.directionColumn !== null) {
    return false;
  }
  if (table === null) return true;
  const signs = minusByRow(table, map.amountColumn, map.decimalComma);
  return (
    !signs.includes('marked') ||
    signs.some((sign) => typeof sign === 'boolean' || sign === 'unreadable')
  );
}

/**
 * `type` is often a bank's own word, such as "Sale". It is left out when no value is a direction,
 * or when only some are and the signs already tell money out from money in.
 */
function guessTypeColumn(
  table: ParsedCsvTable,
  amountColumn: string | null,
  decimalComma: boolean,
): string | null {
  const { column, words, others } = typeWords(table);
  // A blank column says nothing. With no rows there is nothing to judge it by.
  if (words === 0 && table.rows.length > 0) return null;
  if (others === 0) return column;
  const leftOut =
    others === words ||
    signsTellApart(columnCells(table, column), minusByRow(table, amountColumn, decimalComma));
  return leftOut ? null : column;
}

/** Builds a default BankColumnMap from CSV headers and delimiter. */
export function guessBankColumnMap(table: ParsedCsvTable): BankColumnMap {
  const { headers, delimiter } = table;
  const dateColumn = findHeader(headers, DATE_HEADERS);
  const debitColumn = findHeader(headers, DEBIT_HEADERS);
  const creditColumn = findHeader(headers, CREDIT_HEADERS);
  const amountColumn = findHeader(headers, AMOUNT_HEADERS);
  const namedDirection = findHeader(headers, ['direction', 'debit_credit', 'dr_cr']);
  const categoryColumn = findHeader(headers, ['category', 'category_name']);
  const subcategoryColumn = findHeader(headers, ['subcategory', 'subcategory_name']);
  const titleColumn = findHeader(headers, [
    'title',
    'description',
    'merchant',
    'payee',
    'name',
    'memo',
  ]);
  const noteCandidates = ['note', 'notes', 'details', 'memo'].filter(
    (c) => findHeader(headers, [c]) !== titleColumn,
  );
  const noteColumn = findHeader(headers, noteCandidates);
  const accountColumn = findHeader(headers, ['account', 'account_name']);
  const currencyColumn = findHeader(headers, ['currency', 'currency_code', 'ccy']);

  const amountMode: 'single' | 'split' =
    debitColumn !== null || creditColumn !== null ? 'split' : 'single';

  // Only the columns the mode reads: beside debit and credit, "Value" is often a date.
  const readColumns = amountMode === 'split' ? [debitColumn, creditColumn] : [amountColumn];
  const amountCells = readColumns.flatMap((column) => {
    const at = column === null ? -1 : headers.indexOf(column);
    return at < 0 ? [] : table.rows.map((row) => row.cells[at] ?? '');
  });

  const decimalComma = guessDecimalComma(amountCells, delimiter === ';');
  // A column that is blank in every row says nothing, so the step asks instead.
  const namedSpeaks =
    table.rows.length === 0 ||
    columnCells(table, namedDirection).some((cell) => cell.trim() !== '');
  const directionColumn =
    (namedSpeaks ? namedDirection : null) ?? guessTypeColumn(table, amountColumn, decimalComma);

  return {
    dateColumn,
    amountMode,
    amountColumn,
    debitColumn,
    creditColumn,
    directionColumn,
    unsignedAs: presetUnsignedAs(table, { amountColumn, decimalComma }),
    categoryColumn,
    subcategoryColumn,
    titleColumn,
    noteColumn,
    accountColumn,
    currencyColumn,
    decimalComma,
    dateFormat: 'auto',
  };
}

/** Checks whether required date and amount/debit+credit columns are mapped for a bank CSV. */
export function hasRequiredBankColumns(map: BankColumnMap): boolean {
  if (map.dateColumn === null) return false;
  if (map.amountMode === 'split') {
    return map.debitColumn !== null || map.creditColumn !== null;
  }
  return map.amountColumn !== null;
}

/** Classifies a parsed CSV table as `v1`, `pre-v1`, or `bank` and guesses bank column mappings. */
export function detectCsvFormat(table: ParsedCsvTable): CsvDetectionResult {
  const normSet = new Set(table.headers.map(normalizeHeader));
  let format: CsvFormat = 'bank';
  if (normSet.has('kind')) {
    format = 'v1';
  } else if (PRE_V1_MARKERS.some((m) => normSet.has(m))) {
    format = 'pre-v1';
  }
  return {
    format,
    bankMap: guessBankColumnMap(table),
  };
}
