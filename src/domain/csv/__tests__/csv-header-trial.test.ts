import { describe, expect, it } from 'vitest';
import { parseCsvText } from '../index';
import { mustOk } from './csv-reading-fixtures';

const ROW = '01.03.2026;-5,00;Tee';
const NEXT = '02.03.2026;-9,00;Brot';
const FIVE = '01.03.2026;Tee;5,00;;95,00';
const STATEMENT = [
  'Type;Date;Description;Amount',
  'DD;01.03.2026;Tee;-5,00',
  'DD;02.03.2026;Brot;-9,00',
];

describe('header and rows', () => {
  it.each<[string, string[], number | null, number[]]>([
    [
      'a longer row far down',
      [
        'Date,Amount,Description',
        ...Array.from({ length: 40 }, () => '2026-03-01,-5,Tea'),
        '2026-03-02,-9,a,b,c',
      ],
      1,
      Array.from({ length: 41 }, (_, i) => i + 2),
    ],
    ['unknown names and a Total footer', ['a;b;c;d;e', FIVE, 'Total;;5,00;;'], 1, [2, 3]],
    ['3 unknown names', ['Buchtag;Umsatz;Zweck', ROW], 1, [2]],
    ['a balance title above known names', ['Saldo;01.03.2026;95,00', 'Date;Amount', ROW], 2, [3]],
    [
      'a balance title above 3 unknown names',
      ['Saldo;01.03.2026;95,00', 'Buchtag;Umsatz;Zweck', ROW, NEXT],
      2,
      [3, 4],
    ],
    [
      'a title with a number above known names',
      ['Konto;4711;Stand;EUR', 'Datum;Betrag;Text', ROW],
      2,
      [3],
    ],
    ['no header and a later text row', [ROW, 'a;b;c;d', NEXT], null, [1, 2, 3]],
    ['no header and a later row Date;Amount', [ROW, 'Date;Amount', NEXT], null, [1, 2, 3]],
    ['a full text row below known names', ['Date;Amount;Text', 'in;EUR;brutto', ROW], 1, [2, 3]],
    ['no header and an unreadable first date', ['31.02.2026;-5,00;Tee', NEXT], null, [1, 2]],
    ['a date written 20261225', ['20261225;-5,00;Tee', '20261226;-9,00;Brot'], null, [1, 2]],
    [
      'an account number above unknown names and dates written 20260301',
      [
        'Konto;12345678;EUR',
        'Buchtag;Zweck;Umsatz;Rest;Art',
        '20260301;Tee;-5,00;95,00;x',
        '20260302;Brot;-9,00;86,00;x',
      ],
      2,
      [3, 4],
    ],
    [
      'an account number that starts 1234, above known names',
      ['Konto;12340412;Saldo;1000,00', ...STATEMENT],
      2,
      [3, 4],
    ],
    [
      'a period written as two 8-digit dates, above known names',
      ['von;20260301;bis;20260331', ...STATEMENT],
      2,
      [3, 4],
    ],
    [
      'no header and a bare 20251231 as the only amount',
      ['01.03.2026;20251231;Tee', '02.03.2026;20251231;Brot'],
      null,
      [1, 2],
    ],
    [
      'no header and a bare 20251231 as an amount, above a text row',
      ['01.03.2026;20251231;Tee', 'a;b;c', NEXT],
      null,
      [1, 2, 3],
    ],
    [
      'no header, bare 8-digit amounts and a wide text row at the end',
      ['01.03.2026;20251231', '02.03.2026;20251130', 'a;b;c;d'],
      null,
      [1, 2, 3],
    ],
  ])('reads a file with %s', (_name, lines, headerRowNumber, rowNumbers) => {
    const table = mustOk(parseCsvText(lines.join('\n')));
    expect(table.headerRowNumber).toBe(headerRowNumber);
    expect(table.rows.map((r) => r.rowNumber)).toEqual(rowNumbers);
  });
});
