import { err, ok, type Result } from '../result';
import { CSV_LIMITS } from './csv-columns';
import { madeUpHeaders } from './csv-header-names';
import { findHeaderRow } from './csv-header-row';

export type CsvDelimiter = ',' | ';';

export interface ParsedCsvRow {
  /** 1-based physical/logical row index in the file (header is typically row 1). */
  readonly rowNumber: number;
  readonly cells: readonly string[];
}

export interface ParsedCsvTable {
  readonly delimiter: CsvDelimiter;
  readonly headers: readonly string[];
  /** Null when the file has no header row. */
  readonly headerRowNumber: number | null;
  readonly rows: readonly ParsedCsvRow[];
}

interface CsvRecords {
  readonly records: string[][];
  /**
   * Row where a quote opens and never closes, or is closed only by a later row's quote, so rows
   * were read into one cell.
   */
  readonly unclosedQuoteRow: number | null;
  /**
   * Indexes of records where text follows a quoted part that ends with the separator: its own
   * closing quote is lost, and the opening quote of a later cell closed it.
   */
  readonly lostQuoteRecords: ReadonlySet<number>;
}

const FORMULA_TRIGGER = /^[=+\-@\t\r]/;
const PLAIN_NUMBER = /^-?(?:\d+(?:\.\d+)?)$/;

/** Prefixes a leading apostrophe on text cells starting with =, +, -, @, tab or CR unless plain number (02 §5.5 r3). */
export function guardFormula(value: string): string {
  if (value === '' || PLAIN_NUMBER.test(value)) return value;
  return FORMULA_TRIGGER.test(value) ? `'${value}` : value;
}

/** Strips the spreadsheet formula guard apostrophe when importing. */
export function unguardFormula(value: string): string {
  if (value.length >= 2 && value.startsWith("'") && FORMULA_TRIGGER.test(value.slice(1))) {
    return value.slice(1);
  }
  return value;
}

function escapeCell(value: string, delimiter: CsvDelimiter): string {
  const guarded = guardFormula(value);
  if (
    guarded.includes(delimiter) ||
    guarded.includes('"') ||
    guarded.includes('\r') ||
    guarded.includes('\n')
  ) {
    return `"${guarded.replace(/"/g, '""')}"`;
  }
  return guarded;
}

/** Serializes headers and rows as UTF-8 with BOM, CRLF line endings, comma delimiter, and formula guard. */
export function serializeCsvRows(
  headers: readonly string[],
  rows: readonly (readonly string[])[],
): string {
  const lines = [headers.map((h) => escapeCell(h, ',')).join(',')];
  for (const row of rows) {
    lines.push(row.map((cell) => escapeCell(cell, ',')).join(','));
  }
  return `\uFEFF${lines.join('\r\n')}\r\n`;
}

function parseRecords(text: string, delimiter: CsvDelimiter): CsvRecords {
  const records: string[][] = [];
  let row: string[] = [];
  let cell = '';
  let inQuotes = false;
  // The cell's quoted part ran over a line end: only spaces may stand between its closing quote and the cell's end.
  let overLines = false;
  let brokenRow: number | null = null;
  // The cell's quoted part, as far as it is read, ends with the separator.
  let endsWithDelimiter = false;
  const lostQuoteRecords = new Set<number>();

  for (let i = 0; i < text.length; i++) {
    const ch = text[i] ?? '';
    if (inQuotes) {
      if (ch === '\r' || ch === '\n') overLines = true;
      if (ch === '"') {
        if (text[i + 1] === '"') {
          cell += '"';
          endsWithDelimiter = false;
          i++;
        } else {
          inQuotes = false;
        }
      } else {
        endsWithDelimiter = ch === delimiter;
        cell += ch;
      }
      continue;
    }

    if (ch === delimiter || ch === '\r' || ch === '\n') {
      overLines = false;
      endsWithDelimiter = false;
    } else if (ch !== ' ') {
      if (overLines) brokenRow ??= records.length + 1;
      if (endsWithDelimiter) lostQuoteRecords.add(records.length);
    }

    if (ch === '"' && cell === '') {
      inQuotes = true;
    } else if (ch === delimiter) {
      row.push(cell);
      cell = '';
    } else if (ch === '\r' || ch === '\n') {
      if (ch === '\r' && text[i + 1] === '\n') i++;
      row.push(cell);
      records.push(row);
      row = [];
      cell = '';
    } else {
      cell += ch;
    }
  }

  // The record still being read is the one that holds the open quote.
  const unclosedQuoteRow = brokenRow ?? (inQuotes ? records.length + 1 : null);
  if (cell !== '' || row.length > 0) {
    row.push(cell);
    records.push(row);
  }
  return { records, unclosedQuoteRow, lostQuoteRecords };
}

function nonEmptyCount(cells: readonly string[]): number {
  return cells.filter((c) => c.trim() !== '').length;
}

function detectHeaderAndDelimiter(raw: string) {
  const comma = parseRecords(raw, ',');
  const semi = parseRecords(raw, ';');
  const header = findHeaderRow(comma.records, semi.records);
  return header && { ...header, ...(header.delimiter === ';' ? semi : comma) };
}

/**
 * Parses RFC 4180 CSV text, stripping BOM, detecting `,`/`;`, skipping title rows, and unguarding formulas.
 * A refused file's error is the message the person reads.
 */
export function parseCsvText(rawText: string): Result<ParsedCsvTable, string> {
  const stripped = rawText.startsWith('\uFEFF') ? rawText.slice(1) : rawText;
  const detected = detectHeaderAndDelimiter(stripped);
  if (!detected) return err('The selected file is empty or has no readable rows.');

  const { delimiter, headerIndex, records, unclosedQuoteRow, lostQuoteRecords } = detected;
  // A title row above the header is never read, so it cannot move a cell.
  const firstRead = headerIndex ?? 0;
  const lostQuote = [...lostQuoteRecords].find((i) => i >= firstRead);
  const quoteRow = unclosedQuoteRow ?? (lostQuote === undefined ? null : lostQuote + 1);
  if (quoteRow !== null) {
    return err(
      `Row ${String(quoteRow)} has a quote mark (") that is never closed. Fix that row in the file, then choose it again.`,
    );
  }
  const rows: ParsedCsvRow[] = [];
  for (let i = headerIndex === null ? 0 : headerIndex + 1; i < records.length; i++) {
    const cells = records[i] ?? [];
    if (nonEmptyCount(cells) === 0) continue;
    if (rows.length >= CSV_LIMITS.maxRows) {
      return err('File has too many rows (maximum 200,000 rows).');
    }
    rows.push({
      rowNumber: i + 1,
      cells: cells.map(unguardFormula),
    });
  }

  const headers =
    headerIndex === null
      ? madeUpHeaders(rows)
      : (records[headerIndex] ?? []).map((h) => unguardFormula(h).trim());

  return ok({
    delimiter,
    headers,
    headerRowNumber: headerIndex === null ? null : headerIndex + 1,
    rows,
  });
}
