import { describe, expect, it } from 'vitest';
import { parseCsvText } from '../index';
import { mustOk } from './csv-reading-fixtures';

const read = (...lines: string[]) => mustOk(parseCsvText(lines.join('\n')));

describe('the names of a file with no header row', () => {
  it('gives each column its number and first value, as many as the widest row has', () => {
    const table = read('12/25/2026,COFFEE,4.50,', '12/26/2026,TEA,2.00,,x');
    expect(table.headers).toEqual([
      'Column 1 (12/25/2026)',
      'Column 2 (COFFEE)',
      'Column 3 (4.50)',
      'Column 4',
      'Column 5',
    ]);
    expect(table.headerRowNumber).toBeNull();
    expect(table.rows.map((r) => r.rowNumber)).toEqual([1, 2]);
  });

  it('cuts a long first value at 30 characters and takes its formula guard off', () => {
    const table = read(`2026-12-25,-4.50,'=${'a'.repeat(40)}`);
    expect(table.headers[2]).toBe(`Column 3 (=${'a'.repeat(29)})`);
  });

  it('puts a value of several lines on one line', () => {
    expect(read('2026-12-25,-4.50,"two\nlines"').headers[2]).toBe('Column 3 (two lines)');
  });
});
