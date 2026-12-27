import { describe, expect, it } from 'vitest';
import { parseCsvText } from '../index';
import { mustOk } from './csv-reading-fixtures';

const table = (...lines: string[]) => {
  const { delimiter, headers, headerRowNumber, rows } = mustOk(parseCsvText(lines.join('\n')));
  return { delimiter, headers, headerRowNumber, rowNumbers: rows.map((r) => r.rowNumber) };
};

describe('header rows that were lost', () => {
  it('keeps the header of a ; file whose later text holds commas, and every row below it', () => {
    expect(
      table(
        'Datum;Betrag;Text',
        '31.01.2026;-5,00;Tee',
        '01.02.2026;-1.234,56;Miete, Strom, Gas',
        '02.02.2026;-9,00;Brot',
      ),
    ).toEqual({
      delimiter: ';',
      headers: ['Datum', 'Betrag', 'Text'],
      headerRowNumber: 1,
      rowNumbers: [2, 3, 4],
    });
  });

  it('does so with English header names too', () => {
    const read = table(
      'Date;Amount;Description',
      '31.01.2026;-5,00;Tea',
      '01.02.2026;-9,00;Rent, power, gas, water',
    );
    expect(read).toMatchObject({ delimiter: ';', headerRowNumber: 1, rowNumbers: [2, 3] });
  });

  it('is not moved by the one longer row of a 3-column file', () => {
    const read = table(
      'Date,Amount,Description',
      '2026-01-31,-5.00,Tea',
      '2026-02-01,-9.00,Tea, milk',
      '2026-02-02,-4.00,Bread',
    );
    expect(read).toMatchObject({
      headers: ['Date', 'Amount', 'Description'],
      headerRowNumber: 1,
      rowNumbers: [2, 3, 4],
    });
  });

  it('skips a title row when no row has more than 3 cells', () => {
    const read = table('Statement of March', '', 'Date,Amount,Description', '2026-03-01,-5.00,Tea');
    expect(read).toMatchObject({
      headers: ['Date', 'Amount', 'Description'],
      headerRowNumber: 3,
      rowNumbers: [4],
    });
  });

  it('skips a title row that has more than 3 cells', () => {
    const read = table(
      'Account;12345678;From;01.03.2026',
      'Date;Amount;Description;Balance',
      '01.03.2026;-5,00;Tea;95,00',
    );
    expect(read).toMatchObject({ headerRowNumber: 2, rowNumbers: [3] });
  });

  it('keeps the first transaction of a file with no header row', () => {
    const read = table(
      '12/25/2026,COFFEE,4.50,,995.50',
      '12/26/2026,PAYROLL,,900.00,1895.50',
      '12/27/2026,LUNCH,9.00,,1886.50',
    );
    expect(read).toMatchObject({ headerRowNumber: null, rowNumbers: [1, 2, 3] });
  });

  it('keeps the one transaction of a file with no header row', () => {
    expect(table('2026-12-25,-4.50,Coffee')).toMatchObject({
      headerRowNumber: null,
      rowNumbers: [1],
    });
  });
});

describe('header rows that are found rightly today and must stay so', () => {
  it.each<[string, string[], number, string]>([
    [
      'title rows above 5 columns',
      ['Bank;;', '', 'Datum;Text;Soll;Haben;Saldo', '01.03.2026;Tee;5,00;;95,00'],
      3,
      ';',
    ],
    ['a one-line file with a header only', ['Date,Description,Amount,Account'], 1, ','],
    ['a 2-column file', ['Date,Amount', '2026-12-01,-25.00'], 1, ','],
    [
      'a balance title row above 5 columns',
      ['Saldo;01.03.2026;95,00', 'Datum;Text;Soll;Haben;Saldo', '01.03.2026;Tee;5,00;;95,00'],
      2,
      ';',
    ],
  ])('%s', (_name, lines, headerRowNumber, delimiter) => {
    expect(table(...lines)).toMatchObject({ headerRowNumber, delimiter });
  });
});
