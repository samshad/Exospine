import { describe, expect, it } from 'vitest';
import { parseCsvText } from '../index';
import { mustOk } from './csv-reading-fixtures';

const table = (...lines: string[]) => {
  const { headers, headerRowNumber, rows } = mustOk(parseCsvText(lines.join('\n')));
  return { headers, headerRowNumber, rowNumbers: rows.map((r) => r.rowNumber) };
};

const ROW = '01.03.2026;-5,00;Tee';
const NEXT = '02.03.2026;-9,00;Brot';

describe('which text row is the header', () => {
  it('takes known date and amount names before a lower text row', () => {
    expect(table('Datum;Amount;Text', 'x;y;z', ROW)).toMatchObject({ headerRowNumber: 2 });
    expect(table('Date;Amount;Text', 'x;y;z', ROW)).toMatchObject({ headerRowNumber: 1 });
  });

  it('keeps the header and separator of an Exospine file whose note reads as a ; row', () => {
    const lines = ['date,amount,note', '2026-03-01,-5.00,a;5;2026-01-02;6'];
    expect(mustOk(parseCsvText(lines.join('\n')))).toMatchObject({
      delimiter: ',',
      headers: ['date', 'amount', 'note'],
      headerRowNumber: 1,
    });
  });

  it('takes the header, not a title with more cells above it', () => {
    expect(table('Konto;Inhaber;Filiale;Typ;Stand', 'Datum;Betrag;Text', ROW)).toMatchObject({
      headerRowNumber: 2,
      rowNumbers: [3],
    });
  });

  it('takes the header with one name missing', () => {
    expect(table('Konto;Stand', 'Datum;;Text;Betrag', '01.03.2026;x;Tee;5,00')).toMatchObject({
      headerRowNumber: 2,
      rowNumbers: [3],
    });
  });

  it('passes a one-cell row between header and data', () => {
    expect(table('Datum;Betrag;Text', 'in EUR', ROW)).toMatchObject({
      headerRowNumber: 1,
      rowNumbers: [2, 3],
    });
  });

  it('takes the lower of two full text rows', () => {
    expect(table('Buchtag;Umsatz;Zweck', 'in;EUR;brutto', ROW)).toMatchObject({
      headerRowNumber: 2,
    });
  });

  it('takes the first header of two statements', () => {
    const lines = ['Buchtag;Umsatz;Zweck', ROW, '', 'Buchtag;Umsatz;Zweck', NEXT];
    expect(table(...lines)).toMatchObject({ headerRowNumber: 1, rowNumbers: [2, 4, 5] });
  });

  it('is not moved by the other separator in the first transaction', () => {
    expect(table('Buchtag;Umsatz;Zweck', '01.03.2026;-5,00;a, b, c, d, e')).toMatchObject({
      headers: ['Buchtag', 'Umsatz', 'Zweck'],
      headerRowNumber: 1,
    });
  });

  it('finds the header of a file whose first transaction cannot be read', () => {
    expect(table('Buchtag;Umsatz;Zweck', '31.02.2026;-5,00;Tee', NEXT)).toMatchObject({
      headerRowNumber: 1,
      rowNumbers: [2, 3],
    });
  });

  it('keeps a first transaction with an unreadable amount and no header', () => {
    expect(table('01.03.2026;frei;Tee', NEXT)).toMatchObject({
      headerRowNumber: null,
      rowNumbers: [1, 2],
    });
  });

  it.each([
    ['a header only', ['Date,Amount'], 1],
    ['one transaction only', ['01.03.2026;-5,00'], null],
    ['header 32 rows down with no transaction above', [...titles(31), 'a;b;c;d', ROW], 32],
  ])('reads %s', (_name, lines, headerRowNumber) => {
    expect(table(...lines)).toMatchObject({ headerRowNumber });
  });

  it('refuses an empty file', () => {
    expect(parseCsvText('\n  \n').ok).toBe(false);
  });
});

function titles(count: number): string[] {
  return Array.from({ length: count }, () => 'Info');
}
