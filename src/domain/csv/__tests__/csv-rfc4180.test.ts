import { describe, expect, it } from 'vitest';
import {
  CSV_LIMITS,
  CSV_V1_HEADERS,
  guardFormula,
  parseCsvText,
  serializeCsvRows,
  unguardFormula,
} from '../index';
import { EXCLUDED_BUDGETS_MAX } from '../../entries/excluded-budgets-cap';

describe('CSV_V1_HEADERS & CSV_LIMITS', () => {
  it('defines the exact 43 v1 headers in 02 §5.5 order', () => {
    expect(CSV_V1_HEADERS).toHaveLength(43);
    expect(CSV_V1_HEADERS[0]).toBe('id');
    expect(CSV_V1_HEADERS[13]).toBe('category name');
    expect(CSV_V1_HEADERS[14]).toBe('subcategory name');
    expect(CSV_V1_HEADERS[41]).toBe('attachments');
    expect(CSV_V1_HEADERS[42]).toBe('loan_interest_amount');
  });

  it('defines 02 §5.5 limits', () => {
    expect(CSV_LIMITS.maxFileBytes).toBe(50 * 1024 * 1024);
    expect(CSV_LIMITS.maxRows).toBe(200_000);
    expect(CSV_LIMITS.titleMax).toBe(500);
    expect(CSV_LIMITS.noteMax).toBe(5000);
    expect(CSV_LIMITS.iconMax).toBe(64);
    expect(CSV_LIMITS.emojiMax).toBe(64);
    expect(CSV_LIMITS.excludedBudgetsMax).toBe(EXCLUDED_BUDGETS_MAX);
    expect(EXCLUDED_BUDGETS_MAX).toBe(100);
    expect(CSV_LIMITS.repeatEveryMin).toBe(1);
    expect(CSV_LIMITS.repeatEveryMax).toBe(1000);
    expect(CSV_LIMITS.seriesDayMin).toBe(1);
    expect(CSV_LIMITS.seriesDayMax).toBe(31);
  });
});

describe('guardFormula & unguardFormula', () => {
  it('prefixes dangerous leading characters with an apostrophe unless plain number', () => {
    expect(guardFormula('=SUM(A1:A2)')).toBe("'=SUM(A1:A2)");
    expect(guardFormula('+cmd|calc')).toBe("'+cmd|calc");
    expect(guardFormula('-note')).toBe("'-note");
    expect(guardFormula('@mention')).toBe("'@mention");
    expect(guardFormula('\tindented')).toBe("'\tindented");
    expect(guardFormula('\rreturn')).toBe("'\rreturn");

    expect(guardFormula('-40.00')).toBe('-40.00');
    expect(guardFormula('40.00')).toBe('40.00');
    expect(guardFormula('0')).toBe('0');
    expect(guardFormula('Coffee')).toBe('Coffee');
  });

  it('strips leading apostrophe on guarded cells during unguardFormula', () => {
    expect(unguardFormula("'=SUM(A1:A2)")).toBe('=SUM(A1:A2)');
    expect(unguardFormula("'+cmd")).toBe('+cmd');
    expect(unguardFormula("'-note")).toBe('-note');
    expect(unguardFormula("'@mention")).toBe('@mention');
    expect(unguardFormula("'\tindented")).toBe('\tindented');
    expect(unguardFormula("'\rreturn")).toBe('\rreturn');
    expect(unguardFormula("'hello")).toBe("'hello");
  });
});

describe('serializeCsvRows & parseCsvText', () => {
  it('writes UTF-8 BOM, CRLF line endings, comma delimiter, and quotes special cells', () => {
    const csv = serializeCsvRows(
      ['title', 'note', 'amount'],
      [
        ['Coffee, "Latte"', 'Line 1\nLine 2', '-4.50'],
        ['=1+1', '@user', '10.00'],
      ],
    );

    expect(csv.startsWith('\uFEFF')).toBe(true);
    expect(csv.includes('\r\n')).toBe(true);
    expect(csv).toBe(
      '\uFEFFtitle,note,amount\r\n' +
        '"Coffee, ""Latte""","Line 1\nLine 2",-4.50\r\n' +
        "'=1+1,'@user,10.00\r\n",
    );

    const parsed = parseCsvText(csv);
    expect(parsed.ok).toBe(true);
    if (!parsed.ok) return;
    expect(parsed.value.delimiter).toBe(',');
    expect(parsed.value.headers).toEqual(['title', 'note', 'amount']);
    expect(parsed.value.rows).toEqual([
      { rowNumber: 2, cells: ['Coffee, "Latte"', 'Line 1\nLine 2', '-4.50'] },
      { rowNumber: 3, cells: ['=1+1', '@user', '10.00'] },
    ]);
  });

  it('auto-detects semicolon delimiter and skips title rows until > 3 non-empty cells', () => {
    const raw = [
      'Bank Export',
      'Generated 2026-12-01;;',
      'Date;Amount;Title;Category;Note',
      '2026-12-01;-12,50;Lunch;Food;Cafe',
    ].join('\n');

    const parsed = parseCsvText(raw);
    expect(parsed.ok).toBe(true);
    if (!parsed.ok) return;
    expect(parsed.value.delimiter).toBe(';');
    expect(parsed.value.headers).toEqual(['Date', 'Amount', 'Title', 'Category', 'Note']);
    expect(parsed.value.rows).toEqual([
      { rowNumber: 4, cells: ['2026-12-01', '-12,50', 'Lunch', 'Food', 'Cafe'] },
    ]);
  });

  it('handles 2-column bank CSVs where no row has > 3 non-empty cells', () => {
    const raw = 'Date,Amount\n2026-12-01,-25.00\n';
    const parsed = parseCsvText(raw);
    expect(parsed.ok).toBe(true);
    if (!parsed.ok) return;
    expect(parsed.value.headers).toEqual(['Date', 'Amount']);
    expect(parsed.value.rows).toEqual([{ rowNumber: 2, cells: ['2026-12-01', '-25.00'] }]);
  });

  it.each([',', ';'])('refuses a file with an unclosed quote and names its row (%s)', (mark) => {
    const raw = [
      ['Date', 'Description', 'Amount', 'Account'],
      ['2026-02-01', '"Two\nlines"', '-1.00', 'Cash'],
      ['2026-02-02', '"Bob\'s shop', '-5.00', 'Cash'],
      ['2026-02-03', 'Lunch', '-9.00', 'Cash'],
    ]
      .map((cells) => cells.join(mark))
      .join('\n');
    expect(parseCsvText(raw)).toEqual({
      ok: false,
      error: expect.stringContaining('Row 3 has a quote mark (")') as string,
    });
  });

  it('refuses a file whose last character opens a quote', () => {
    expect(parseCsvText('Date,Amount\n2026-02-01,-1.00\n"')).toEqual({
      ok: false,
      error: expect.stringContaining('Row 3 has a quote mark (")') as string,
    });
  });

  it('reads a file that ends right after a closed quote', () => {
    const parsed = parseCsvText('Date,Amount,Note\n2026-02-01,-1.00,"Two\nlines"');
    expect(parsed.ok && parsed.value.rows).toEqual([
      { rowNumber: 2, cells: ['2026-02-01', '-1.00', 'Two\nlines'] },
    ]);
  });

  it('rejects empty files and files exceeding 200,000 rows', () => {
    const empty = parseCsvText('\uFEFF   \r\n  ');
    expect(empty.ok).toBe(false);

    const header = 'Date,Amount\n';
    const manyRows = '2026-12-01,1.00\n'.repeat(CSV_LIMITS.maxRows + 1);
    const overLimit = parseCsvText(header + manyRows);
    expect(overLimit.ok).toBe(false);
    if (!overLimit.ok) {
      expect(overLimit.error).toBe('File has too many rows (maximum 200,000 rows).');
    }
  });
});
