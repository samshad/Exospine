/** A header as it is compared: case, spaces, `/` and `-` do not count. */
export function normalizeHeader(header: string): string {
  return header
    .trim()
    .toLowerCase()
    .replace(/[\s/-]+/g, '_');
}

export const DATE_HEADERS = [
  'date',
  'transaction_date',
  'posted_date',
  'posting_date',
  'occurred_on',
] as const;

export const DEBIT_HEADERS = ['debit', 'withdrawal', 'outflow', 'money_out'] as const;

export const CREDIT_HEADERS = ['credit', 'deposit', 'inflow', 'money_in'] as const;

export const AMOUNT_HEADERS = ['amount', 'value', 'total', 'sum'] as const;

/** How much of a column's first value its made-up name holds. */
const SHOWN_CHARACTERS = 30;

/**
 * The names of a file with no header row, "Column 1 (12/25/2026)": as many as the widest row has
 * cells, each with its column's first value.
 */
export function madeUpHeaders(rows: readonly { readonly cells: readonly string[] }[]): string[] {
  const width = rows.reduce((widest, row) => Math.max(widest, row.cells.length), 0);
  const first = rows[0]?.cells ?? [];
  return Array.from({ length: width }, (_, at) => {
    const value = (first[at] ?? '').trim().replace(/\s+/g, ' ');
    const shown = Array.from(value).slice(0, SHOWN_CHARACTERS).join('');
    const name = `Column ${String(at + 1)}`;
    return shown === '' ? name : `${name} (${shown})`;
  });
}
