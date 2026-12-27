import { describe, expect, it } from 'vitest';
import { parseCsvText, serializeCsvRows } from '../index';
import { importFile } from './csv-reading-fixtures';

const HEADER = 'Date,Description,Amount,Memo';
const cellsOf = (text: string) => {
  const parsed = parseCsvText(text);
  return parsed.ok ? parsed.value.rows.map((row) => row.cells) : parsed.error;
};
const refusal = (row: number) =>
  `Row ${String(row)} has a quote mark (") that is never closed. Fix that row in the file, then choose it again.`;

describe('a quote that a later row closes', () => {
  const open = '2026-03-01,"Bob\'s shop,-5.00,x';

  it('never stores two rows as one', () => {
    const lines = [HEADER, open, '2026-03-02,"Tea",-9.00,y', '2026-03-03,Bus,-3.00,z'];
    let stored: unknown = 'refused';
    try {
      stored = importFile(lines, 'USD').stored;
    } catch {
      // The file is refused, as it should be.
    }
    expect(stored).toBe('refused');
  });

  it.each([
    ['a quoted cell', ['2026-03-02,"Tea",-9.00,y']],
    ['an empty quoted cell, then a quoted one', ['2026-03-02,"",-9.00,y', '2026-03-03,"Tea",-1,z']],
    ['only an empty quoted cell', ['2026-03-02,"",-9.00,y']],
    ['a cell that starts with a quoted word', ['2026-03-02,"""Best"" shop",-9.00,y']],
    ['a second open quote', ['2026-03-02,"Tom,-9.00,y']],
    ['a quoted cell that starts with a space', ['2026-03-02," Tea",-9.00,y']],
  ])('names the row it opens in, before %s', (_name, rows) => {
    expect(cellsOf([HEADER, open, ...rows].join('\n'))).toBe(refusal(2));
  });

  it('names the row in a semicolon file', () => {
    const raw = [HEADER, open, '2026-03-02,"Tea",-9.00,y'].join('\n').replaceAll(',', ';');
    expect(cellsOf(raw)).toBe(refusal(2));
  });

  it('counts a title, an empty line and a cell over several lines as one row each', () => {
    const above = ['"My\nbank",,,', '', HEADER, '2026-02-28,"Two\nlines",-1.00,x'];
    const rows = [...above, open, '2026-03-02,"Tea",-9.00,y'];
    expect(cellsOf(rows.join('\n'))).toBe(refusal(5));
  });

  it('keeps reading an Exospine file with a long note', () => {
    const note = 'Line 1, "quoted"\n\n"Whole line"\r\n  "";",\nend "x" of it"';
    const text = serializeCsvRows(['date', 'title', 'amount', 'note'], [['d', 't', '1', note]]);
    expect(cellsOf(text)).toEqual([['d', 't', '1', note]]);
  });

  it('keeps reading a bank note with line breaks', () => {
    expect(cellsOf(`${HEADER}\r\n2026-03-01,"Two\r\nlines",-5.00,"a\nb"\r\n`)).toEqual([
      ['2026-03-01', 'Two\r\nlines', '-5.00', 'a\nb'],
    ]);
    expect(cellsOf(`${HEADER}\n2026-03-01,"Two\nlines" ,-5.00,x`)).toEqual([
      ['2026-03-01', 'Two\nlines ', '-5.00', 'x'],
    ]);
  });

  describe.each([
    ['LF', '\n'],
    ['CRLF', '\r\n'],
    ['CR', '\r'],
  ])('a correct quoted cell over several lines (%s)', (_name, eol) => {
    const long = `Two${eol}"big" lines`;
    const quoted = `"Two${eol}""big"" lines"`;
    const next = `${eol}2026-03-02,Bus,-3.00,y`;

    it.each([
      ['a separator', `2026-03-01,${quoted},-5.00,x${next}`, ['2026-03-01', long, '-5.00', 'x']],
      ['a line end', `2026-03-01,a,-5.00,${quoted}${next}`, ['2026-03-01', 'a', '-5.00', long]],
      [
        'spaces and a separator',
        `2026-03-01,${quoted}  ,-5.00,x${next}`,
        ['2026-03-01', `${long}  `, '-5.00', 'x'],
      ],
    ])('reads it before %s', (_case, rows, first) => {
      expect(cellsOf(`${HEADER}${eol}${rows}`)).toEqual([
        first,
        ['2026-03-02', 'Bus', '-3.00', 'y'],
      ]);
    });

    it('reads it before the end of the file', () => {
      expect(cellsOf(`${HEADER}${eol}2026-03-01,a,-5.00,${quoted}`)).toEqual([
        ['2026-03-01', 'a', '-5.00', long],
      ]);
    });

    it('names the row where the quote opened when text follows', () => {
      expect(cellsOf(`${HEADER}${eol}2026-03-01,${quoted} shop,-5.00,x`)).toBe(refusal(2));
    });
  });

  describe('a closing quote lost inside one line', () => {
    const header = '"Date","Description","Amount","Balance"';
    const lost = '"2026-03-01","Bob,"-5.00","100.00"';

    it.each([
      ['a comma file', [header, lost]],
      ['a semicolon file', [header, lost].map((line) => line.replaceAll(',', ';'))],
      ['an empty cell after it', [header, '"2026-03-01","Bob,"","100.00"']],
    ])('refuses the short row it leaves in %s', (_case, lines) => {
      expect(cellsOf(lines.join('\n'))).toBe(refusal(2));
    });

    it.each([
      ['an amount in groups fills the row', '"2026-03-01","Bob,"-1,25,000.00","3,22,660.00"'],
      ['the row ends with a separator', `${lost},`],
      ['the amount has no quotes', '"2026-03-01","Bob,-5.00,"100.00"'],
    ])('refuses it when %s', (_case, row) => {
      expect(cellsOf(`${header}\n${row}`)).toBe(refusal(2));
    });

    it('refuses it in the header row', () => {
      const lines = [
        '"Date","Description,"Reference","Amount","Balance"',
        '"2026-03-01","Bob","778899","-5.00","100.00"',
      ];
      expect(cellsOf(lines.join('\n'))).toBe(refusal(1));
    });

    it('names its row when a title, an empty line and a cell over lines stand above', () => {
      const above = ['"Smith, Bob" account', '', header, '"2026-02-28","Two\nlines","-1.00","x"'];
      expect(cellsOf([...above, lost].join('\n'))).toBe(refusal(5));
    });

    it('keeps reading a quoted word in a full row and in a short one', () => {
      const rows = ['2026-03-01,"Bob" shop,-5.00,x', '2026-03-02,"Bob" shop,-5.00'];
      expect(cellsOf([HEADER, ...rows].join('\n'))).toEqual([
        ['2026-03-01', 'Bob shop', '-5.00', 'x'],
        ['2026-03-02', 'Bob shop', '-5.00'],
      ]);
    });

    it('keeps reading a quoted separator followed by a word in a full row and in a short one', () => {
      const rows = ['2026-03-01,"Smith, Bob" shop,-5.00,x', '2026-03-02,"Smith, Bob" shop,-5.00'];
      expect(cellsOf([HEADER, ...rows].join('\n'))).toEqual([
        ['2026-03-01', 'Smith, Bob shop', '-5.00', 'x'],
        ['2026-03-02', 'Smith, Bob shop', '-5.00'],
      ]);
    });

    it('keeps reading a title row above the header with such a quote', () => {
      const rows = ['"Smith, Bob" account', '"Smith," Bob', HEADER, '2026-03-01,a,-5.00,x'];
      expect(cellsOf(rows.join('\n'))).toEqual([['2026-03-01', 'a', '-5.00', 'x']]);
    });
  });

  it('keeps reading a quoted word on one line', () => {
    expect(cellsOf(`${HEADER}\n2026-03-01,"Bob" shop,-5.00,x`)).toEqual([
      ['2026-03-01', 'Bob shop', '-5.00', 'x'],
    ]);
    expect(cellsOf(`${HEADER}\n2026-03-01,TV 32" wide,-5.00,x`)).toEqual([
      ['2026-03-01', 'TV 32" wide', '-5.00', 'x'],
    ]);
  });
});
