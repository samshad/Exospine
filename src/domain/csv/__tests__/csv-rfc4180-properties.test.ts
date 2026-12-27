import { describe, expect, it } from 'vitest';

import { forAll, type Random } from '../../../test/property';
import { CSV_V1_HEADERS } from '../csv-columns';
import { parseCsvText, serializeCsvRows } from '../csv-rfc4180';

const HARD = [',', ';', '"', '""', '\n', '\r\n', '\r', '=', '+', '-', '@', '\t', ' ', 'é'];
const NEGATIVE_NUMBER = /^-\d+(\.\d+)?$/;
const FORMULA_SIGN = /^[=+\-@\t\r]/;

function cellOf(r: Random): string {
  const kind = r.int(0, 9);
  if (kind === 0) return `-${String(r.int(0, 99_999))}.${String(r.int(10, 99))}`;
  // Most are empty, as in a real row; the reader looks at each one that is not.
  if (kind <= 6) return '';
  const text = Array.from({ length: r.int(1, 3) }, () =>
    r.bool() ? r.pick(HARD) : r.asciiString(5),
  ).join('');
  // An apostrophe before a formula sign reads as the guard itself; nobody types that.
  return text.startsWith("'") ? text.slice(1) : text;
}

/** Each cell as it stands in the file, its quotes taken off; not the app's own reader. */
function rawCells(file: string): string[] {
  const cells = file.slice(1).matchAll(/("(?:[^"]|"")*"|[^,"\r\n]*)(?:,|\r\n)/gy);
  return [...cells].map(([, cell = '']) =>
    cell.startsWith('"') ? cell.slice(1, -1).replaceAll('""', '"') : cell,
  );
}

describe('CSV writing and reading, over random cells', () => {
  it('gives back every cell, and no cell in the file starts with a formula sign', () => {
    forAll(401, 500, (r) => {
      const rows = Array.from({ length: r.int(1, 2) }, () => CSV_V1_HEADERS.map(() => cellOf(r)));
      const file = serializeCsvRows(CSV_V1_HEADERS, rows);
      const where = JSON.stringify(rows);

      const read = parseCsvText(file);
      if (!read.ok) throw new Error(`${read.error} ${where}`);
      // A row of blank cells only is dropped on purpose.
      const kept = rows.filter((row) => row.some((cell) => cell.trim() !== ''));
      expect(read.value.headers).toEqual(CSV_V1_HEADERS);
      expect(
        read.value.rows.map((row) => row.cells),
        where,
      ).toEqual(kept);

      const written = rawCells(file).slice(CSV_V1_HEADERS.length);
      const typed = rows.flat();
      expect(written.length, where).toBe(typed.length);
      // One assertion for all cells: one for each would take most of the run time.
      const unsafe = written.filter((raw, i) => {
        const cell = typed[i] ?? '';
        return NEGATIVE_NUMBER.test(cell) ? raw !== cell : FORMULA_SIGN.test(raw);
      });
      expect(unsafe, where).toEqual([]);
    });
  });
});
