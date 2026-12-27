import { describe, expect, it } from 'vitest';
import { parseCsvText } from '../index';
import { mustOk } from './csv-reading-fixtures';

const read = (...lines: string[]) => {
  const { headerRowNumber, rows } = mustOk(parseCsvText(lines.join('\n')));
  return { headerRowNumber, rowNumbers: rows.map((r) => r.rowNumber) };
};

describe('rows of data above a lower text row (#693)', () => {
  it('lists the pending rows that stand above a second header', () => {
    const names = 'Date,Description,Amount (USD)';
    expect(
      read(names, 'Pending,Taxi,-12.00', 'Pending,Tea,-3.00', names, '03/13/2026,Rent,-900.00'),
    ).toEqual({ headerRowNumber: 1, rowNumbers: [2, 3, 4, 5] });
  });

  it('lists every row of a file with unreadable dates and a wide text row at its end', () => {
    expect(
      read('Buchtag;Zweck;Umsatz', '20260301;Tee;-5,00', '20260302;Brot;-9,00', 'a;b;c;d'),
    ).toEqual({ headerRowNumber: 1, rowNumbers: [2, 3, 4] });
  });
});
