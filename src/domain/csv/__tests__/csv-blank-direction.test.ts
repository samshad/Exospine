import { describe, expect, it } from 'vitest';
import type { Direction } from '../../entries/entry-facts';
import { asksUnsignedAs, detectCsvFormat, parseCsvText } from '../index';
import { importFile, mustOk, planFile } from './csv-reading-fixtures';

const BLANK = 'The direction is blank and the amount has no minus sign';

const table = (lines: readonly string[]) => mustOk(parseCsvText(lines.join('\n')));
const mapOf = (lines: readonly string[]) => detectCsvFormat(table(lines)).bankMap;

const fileOf = (column: string, ...rows: [string, string][]) => [
  `Date,Description,${column},Amount`,
  ...rows.map(([word, cell]) => `2026-03-01,Row,"${word}","${cell}"`),
];

function read(lines: readonly string[], currency = 'USD', options = {}) {
  const { stored, skipped } = importFile(lines, currency, options);
  return { stored: stored.map((row) => row.slice(1)), skipped };
}

/** The row under test, then a filled row that keeps the Direction column preselected. */
const beside = (word: string, cell: string, control = '1.00') =>
  fileOf('Direction', [word, cell], ['DEBIT', control]);

describe('a blank cell in a Direction column (#693)', () => {
  it('skips and lists the unsigned row, and saves the others', () => {
    const lines = fileOf('Direction', ['DEBIT', '5.00'], ['CREDIT', '7.00'], ['', '6.00']);
    expect(read(lines)).toEqual({
      stored: [
        [500, 'outflow'],
        [700, 'inflow'],
      ],
      skipped: [`Row 4: ${BLANK}`],
    });
  });

  it.each<[string, string, number, Direction]>([
    ['', '-6.00', 600, 'outflow'],
    ['', '6.00-', 600, 'outflow'],
    ['', '(6.00)', 600, 'outflow'],
    ['', '6.00 CR', 600, 'inflow'],
    ['', '6.00 DR', 600, 'outflow'],
    ['', '0.00', 0, 'inflow'],
    ['DEBIT', '6.00', 600, 'outflow'],
    ['DEBIT', '-6.00', 600, 'outflow'],
    ['CREDIT', '6.00', 600, 'inflow'],
    ['CREDIT', '-6.00', 600, 'inflow'],
  ])('saves direction "%s" with amount "%s"', (word, cell, amount, direction) => {
    expect(read(beside(word, cell))).toEqual({
      stored: [
        [amount, direction],
        [100, 'outflow'],
      ],
      skipped: [],
    });
  });

  it.each([
    ['', '6.00', BLANK],
    ['', '$6.00', BLANK],
    ['', '+6.00', BLANK],
    ['', '', 'Unable to parse amount'],
    ['', 'abc', 'Unable to parse amount'],
    ['REVERSAL', '6.00', 'Unreadable direction: REVERSAL'],
    ['REVERSAL', '-6.00', 'Unreadable direction: REVERSAL'],
  ])('skips direction "%s" with amount "%s"', (word, cell, reason) => {
    expect(read(beside(word, cell))).toEqual({
      stored: [[100, 'outflow']],
      skipped: [`Row 2: ${reason}`],
    });
  });

  it('counts a cell of spaces only as blank', () => {
    expect(read(beside('   ', '6.00')).skipped).toEqual([`Row 2: ${BLANK}`]);
  });

  it.each([
    ['JPY', '600', '5', 5],
    ['KWD', '6.000', '5.000', 5000],
    ['USD', '$6.00', '5.00', 500],
    ['JPY', '$6.00', '5', 5],
  ])('skips once into a %s Account: "%s"', (currency, cell, control, amount) => {
    expect(read(beside('', cell, control), currency)).toEqual({
      stored: [[amount, 'outflow']],
      skipped: [`Row 2: ${BLANK}`],
    });
  });

  it('creates no Category that only the skipped row names', () => {
    const plan = planFile(
      [
        'Date,Description,Direction,Amount,Category',
        '2026-03-01,Row,DEBIT,5.00,Travel',
        '2026-03-02,Row,,6.00,Food',
      ],
      'USD',
    );
    expect(plan.newCategories.map((c) => c.name)).toEqual(['Travel']);
    expect(plan.counts.rowsSkipped).toBe(1);
  });

  it('follows the same rule for a column picked by hand', () => {
    const lines = fileOf('Way', ['DEBIT', '5.00'], ['', '6.00'], ['', '-7.00']);
    expect(read(lines, 'USD', { directionColumn: 'Way' })).toEqual({
      stored: [
        [500, 'outflow'],
        [700, 'outflow'],
      ],
      skipped: [`Row 3: ${BLANK}`],
    });
  });

  it('follows it for a picked column that is blank in every row', () => {
    const lines = fileOf('Way', ['', '6.00'], ['', '-7.00']);
    expect(read(lines, 'USD', { directionColumn: 'Way' })).toEqual({
      stored: [[700, 'outflow']],
      skipped: [`Row 2: ${BLANK}`],
    });
  });

  it.each<Direction>(['inflow', 'outflow'])(
    'still skips the row when the unsigned answer is %s',
    (unsignedAs) => {
      expect(read(beside('', '6.00'), 'USD', { unsignedAs })).toEqual({
        stored: [[100, 'outflow']],
        skipped: [`Row 2: ${BLANK}`],
      });
    },
  );
});

describe('which Direction column is preselected (#693)', () => {
  describe.each(['Direction', 'Debit/Credit', 'DR/CR'])('a column named %s', (name) => {
    const blank = fileOf(name, ['', '5.00'], ['', '6.00']);

    it('is left out when blank in every row, and the question is asked', () => {
      const map = mapOf(blank);
      expect(map.directionColumn).toBeNull();
      expect(asksUnsignedAs(map)).toBe(true);
    });

    it('then saves the rows as money out when that is answered', () => {
      expect(read(blank, 'USD', { unsignedAs: 'outflow' })).toEqual({
        stored: [
          [500, 'outflow'],
          [600, 'outflow'],
        ],
        skipped: [],
      });
    });

    it('is kept with one filled cell', () => {
      expect(mapOf(fileOf(name, ['', '5.00'], ['DEBIT', '6.00'])).directionColumn).toBe(name);
    });

    it('is kept in a file with no rows', () => {
      expect(mapOf(fileOf(name)).directionColumn).toBe(name);
    });
  });

  it('takes a filled Type over a blank Direction', () => {
    const lines = [
      'Date,Description,Direction,Type,Amount',
      '2026-03-01,Row,,DEBIT,5.00',
      '2026-03-02,Row,,CREDIT,6.00',
    ];
    expect(mapOf(lines).directionColumn).toBe('Type');
  });
});

describe('files the blank Direction rule leaves alone (#693)', () => {
  it('saves an Exospine v1 row with a blank direction as money in', () => {
    const lines = [
      'id,account,amount,currency,date,kind,direction,status',
      'a,Cash,6.00,USD,2026-03-01,standard,,posted',
    ];
    expect(detectCsvFormat(table(lines)).format).toBe('v1');
    expect(read(lines)).toEqual({ stored: [[600, 'inflow']], skipped: [] });
  });

  it('reads separate debit and credit columns by the column', () => {
    const lines = [
      'Date,Description,Direction,Debit,Credit',
      '2026-03-01,Row,DEBIT,5.00,',
      '2026-03-02,Row,,6.00,',
      '2026-03-03,Row,,,7.00',
    ];
    expect(read(lines)).toEqual({
      stored: [
        [500, 'outflow'],
        [600, 'outflow'],
        [700, 'inflow'],
      ],
      skipped: [],
    });
  });
});
