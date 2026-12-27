import { describe, expect, it } from 'vitest';
import { parseCsvText } from '../index';
import { importFile, mustOk } from './csv-reading-fixtures';

const UNKNOWN = {
  dateColumn: 'Buchtag',
  amountColumn: 'Umsatz',
  titleColumn: 'Zweck',
  decimalComma: true,
  unsignedAs: 'inflow',
} as const;

const TEA_AND_BREAD = [
  ['Tee', 500, 'outflow'],
  ['Brot', 900, 'outflow'],
];

const read = (lines: readonly string[]) => mustOk(parseCsvText(lines.join('\n')));

describe('a balance line above the header', () => {
  const rows = ['01.03.2026;-5,00;Tee', '02.03.2026;-9,00;Brot'];

  it('is a title when its date stands in another column than the dates below', () => {
    const lines = ['Saldo;01.03.2026;95,00', 'Buchtag;Umsatz;Zweck', ...rows];
    expect(read(lines).headerRowNumber).toBe(2);
    expect(importFile(lines, 'EUR', UNKNOWN)).toEqual({ stored: TEA_AND_BREAD, skipped: [] });
  });

  it('is a title also when one row below has its date elsewhere', () => {
    const lines = [
      'Saldo;01.03.2026;95,00',
      'Buchtag;Umsatz;Zweck',
      ...rows,
      'Summe;31.03.2026;-14,00',
    ];
    expect(read(lines).headerRowNumber).toBe(2);
  });

  it('is a transaction when its date stands in the column of the dates below', () => {
    const lines = ['01.03.2026;Saldo;95,00', 'Datum;Betrag;Text', ...rows];
    const table = read(lines);
    expect(table.headerRowNumber).toBeNull();
    const map = {
      dateColumn: table.headers[0] ?? '',
      amountColumn: table.headers[1] ?? '',
      titleColumn: table.headers[2] ?? '',
      decimalComma: true,
      unsignedAs: 'inflow',
    } as const;
    const { stored, skipped } = importFile(lines, 'EUR', map);
    expect(stored.map(([title]) => title)).toEqual(['Tee', 'Brot']);
    expect(skipped.map((s) => s.slice(0, 6))).toEqual(['Row 1:', 'Row 2:']);
  });
});

describe('files whose rows were taken for a header', () => {
  it('keeps every row of a file with no header and a text row in the middle', () => {
    const lines = [
      '01.03.2026;-5,00;Tee',
      'Konto;zwei;in;EUR',
      '02.03.2026;-9,00;Brot',
      '03.03.2026;-4,00;Obst',
    ];
    const table = read(lines);
    expect(table.headerRowNumber).toBeNull();
    const [date = '', amount = '', title = ''] = table.headers;
    const map = {
      dateColumn: date,
      amountColumn: amount,
      titleColumn: title,
      decimalComma: true,
      unsignedAs: 'inflow',
    } as const;
    const saved = importFile(lines, 'EUR', map);
    expect(saved.stored).toEqual([...TEA_AND_BREAD, ['Obst', 400, 'outflow']]);
    expect(saved.skipped).toHaveLength(1);
  });

  it('keeps the first transaction of a file with no header row', () => {
    const lines = ['01.03.2026;-5,00;Tee', '02.03.2026;-9,00;Brot'];
    const [date = '', amount = '', title = ''] = read(lines).headers;
    const map = {
      dateColumn: date,
      amountColumn: amount,
      titleColumn: title,
      decimalComma: true,
      unsignedAs: 'inflow',
    } as const;
    expect(importFile(lines, 'EUR', map)).toEqual({ stored: TEA_AND_BREAD, skipped: [] });
  });

  it('keeps every row when a comma footer of 4 cells stands below a ; file', () => {
    const table = read(['01.03.2026;-5,00;Tee', '02.03.2026;-9,00;Brot', 'a,b,c,d']);
    expect(table).toMatchObject({ delimiter: ';', headerRowNumber: null });
    expect(table.rows.map((r) => r.rowNumber)).toEqual([1, 2, 3]);
  });

  it('skips a title row of 4 or more cells above unknown names', () => {
    const lines = [
      'Konto;12345678;vom;01.03.2026',
      'Buchtag;Umsatz;Zweck',
      '01.03.2026;-5,00;Tee',
      '02.03.2026;-9,00;Brot',
    ];
    expect(read(lines).headerRowNumber).toBe(2);
    expect(importFile(lines, 'EUR', UNKNOWN)).toEqual({ stored: TEA_AND_BREAD, skipped: [] });
  });
});
