import { describe, expect, it } from 'vitest';
import type { Direction } from '../../entries/entry-facts';
import { asksUnsignedAs, detectCsvFormat, parseCsvText } from '../index';
import { importFile, planFile } from './csv-reading-fixtures';

function mapOf(lines: readonly string[]) {
  const table = parseCsvText(lines.join('\n'));
  if (!table.ok) throw new Error(table.error);
  return detectCsvFormat(table.value).bankMap;
}

const saved = (lines: readonly string[], unsignedAs: Direction | null, currency = 'USD') =>
  importFile(lines, currency, { unsignedAs }).stored.map((row) => row.slice(1));

const amounts = (...cells: string[]) => [
  'Date,Description,Amount',
  ...cells.map((cell) => `2026-03-01,Row,"${cell}"`),
];

const typed = (...rows: [string, string][]) => [
  'Date,Description,Type,Amount',
  ...rows.map(([word, cell]) => `2026-03-01,Row,${word},${cell}`),
];

describe('amounts without a minus sign', () => {
  it('preselects nothing when no amount has a minus', () => {
    const map = mapOf(amounts('45.00', '60.00'));
    expect([asksUnsignedAs(map), map.unsignedAs]).toEqual([true, null]);
  });

  // Until #693 this file was saved as money in, with Income Categories, without a word.
  it('saves a card file as spending, with Expense Categories, when "Money out" is answered', () => {
    const lines = [
      'Date,Description,Amount,Category',
      '2026-03-01,Groceries,45.00,Food',
      '2026-03-02,Fuel,60.00,Car',
    ];
    expect(mapOf(lines).unsignedAs).toBeNull();
    const plan = planFile(lines, 'USD', { unsignedAs: 'outflow' });
    expect(plan.entriesToSave.map((e) => e.direction)).toEqual(['outflow', 'outflow']);
    expect(plan.newCategories.map((c) => c.kind)).toEqual(['expense', 'expense']);
    expect([plan.notes, plan.skippedRows]).toEqual([[], []]);
  });

  it('does not count a minus zero as a minus', () => {
    expect(mapOf(amounts('5.00', '-0.00')).unsignedAs).toBeNull();
  });

  it.each(['-20.00', '(20.00)'])('preselects "Money in" when most amounts are like %s', (cell) => {
    expect(mapOf(amounts('5.00', cell, cell)).unsignedAs).toBe('inflow');
    expect(mapOf(amounts('-45.00', '-60.00', '20.00')).unsignedAs).toBe('inflow');
  });

  it('asks for as many amounts with a minus as without', () => {
    expect(mapOf(amounts('5.00', '-20.00')).unsignedAs).toBeNull();
  });

  it('counts no zero, blank or unreadable amount', () => {
    expect(mapOf(amounts('-5.00', '0.00', '', 'abc')).unsignedAs).toBe('inflow');
    expect(mapOf(amounts('5.00', '-6.00', '-0.00', '-abc')).unsignedAs).toBeNull();
  });

  it('asks for a card statement with one refund, and saves the answer', () => {
    const lines = amounts('45.00', '60.00', '-20.00');
    expect(mapOf(lines).unsignedAs).toBeNull();
    expect(saved(lines, 'outflow')).toEqual([
      [4500, 'outflow'],
      [6000, 'outflow'],
      [2000, 'inflow'],
    ]);
  });

  it.each([
    ['JPY', '500', '-20', 500, 20],
    ['USD', '5.00', '(20.00)', 500, 2000],
    ['KWD', '5.000', '-20.000', 5000, 20000],
  ])('turns both signs with "Money out" in %s', (currency, plus, minus, first, second) => {
    expect(saved(amounts(plus, minus), 'outflow', currency)).toEqual([
      [first, 'outflow'],
      [second, 'inflow'],
    ]);
  });

  it('keeps a zero as it is read today', () => {
    expect(saved(amounts('0.00'), 'outflow')).toEqual([[0, 'inflow']]);
  });

  it('never turns a row of a Direction column, also one with a blank cell', () => {
    const lines = [
      'Date,Description,Direction,Amount',
      '2026-03-01,Row,CREDIT,5.00',
      '2026-03-02,Row,,6.00',
    ];
    expect(asksUnsignedAs(mapOf(lines))).toBe(false);
    expect(saved(lines, 'outflow')).toEqual([
      [500, 'inflow'],
      [600, 'inflow'],
    ]);
  });

  it('never turns separate debit and credit columns', () => {
    const lines = ['Date,Description,Debit,Credit', '2026-03-01,Row,,5.00'];
    expect(asksUnsignedAs(mapOf(lines))).toBe(false);
    expect(saved(lines, 'outflow')).toEqual([[500, 'inflow']]);
  });

  it.each([
    [typed(['Sale', '5.00'], ['Sale', '6.00'])],
    [typed(['Purchase', '5.00'], ['Payment', '-20.00'])],
  ])('leaves out a Type column without a direction, and asks', (lines) => {
    const map = mapOf(lines);
    expect([map.directionColumn, map.unsignedAs]).toEqual([null, null]);
  });
});

describe('a Type column that is blank in every row', () => {
  it.each([
    ['5.00', null],
    ['-5.00', 'inflow'],
  ])('says nothing, so the amounts decide the question: %s', (cell, preset) => {
    const map = mapOf(typed(['', cell], ['', cell], ['', '6.00']));
    expect([map.directionColumn, asksUnsignedAs(map), map.unsignedAs]).toEqual([
      null,
      true,
      preset,
    ]);
  });
});

describe('each file that is asked, down to the saved rows', () => {
  it.each([
    [typed(['Sale', '5.00'], ['Sale', '6.00']), 'inflow' as const, ['inflow', 'inflow']],
    [typed(['Sale', '5.00'], ['Sale', '6.00']), 'outflow' as const, ['outflow', 'outflow']],
    [typed(['Purchase', '5.00'], ['Payment', '-20.00']), 'outflow' as const, ['outflow', 'inflow']],
    [
      typed(['ACH_DEBIT', '-5.00'], ['DEBIT', '-6.00'], ['ACH_CREDIT', '20.00']),
      'inflow' as const,
      ['outflow', 'outflow', 'inflow'],
    ],
  ])('saves what was answered, file %#', (lines, answer, directions) => {
    const map = mapOf(lines);
    expect([map.directionColumn, map.unsignedAs === null || map.unsignedAs === 'inflow']).toEqual([
      null,
      true,
    ]);
    expect(saved(lines, answer).map((row) => row[1])).toEqual(directions);
  });

  it('keeps Type for DEBIT and ACH_DEBIT without a minus, and skips the other word', () => {
    const lines = typed(['DEBIT', '5.00'], ['ACH_DEBIT', '6.00']);
    expect(mapOf(lines).directionColumn).toBe('Type');
    const result = importFile(lines, 'USD');
    expect(result.stored.map((row) => row.slice(1))).toEqual([[500, 'outflow']]);
    expect(result.skipped).toHaveLength(1);
  });
});

describe('amounts with a currency mark', () => {
  it('counts a minus before the mark', () => {
    expect(mapOf(amounts('$5.00', '-$20.00', '-$6.00')).unsignedAs).toBe('inflow');
  });

  it('keeps Type when DEBIT and CREDIT carry a mark and share a sign', () => {
    const lines = typed(['DEBIT', '$5.00'], ['CREDIT', '$20.00'], ['REVERSAL', '-5.00']);
    expect(mapOf(lines).directionColumn).toBe('Type');
    expect(saved(lines, null)).toEqual([
      [500, 'outflow'],
      [2000, 'inflow'],
    ]);
  });

  // XBT stands for a Custom Currency, which the guess cannot read but the import can.
  it('keeps Type when the amount of a DEBIT or CREDIT row cannot be read', () => {
    const lines = typed(['DEBIT', '5.00 XBT'], ['CREDIT', '20.00 XBT'], ['REVERSAL', '-5.00']);
    expect(mapOf(lines).directionColumn).toBe('Type');
  });

  it.each(['', '0.00'])('passes over a DEBIT row whose amount is "%s"', (cell) => {
    const lines = typed(['DEBIT', cell], ['CREDIT', '20.00'], ['FEE', '-2.00']);
    expect(mapOf(lines).directionColumn).toBeNull();
  });
});

describe('a Type column where only some words are directions', () => {
  it.each([
    [typed(['DEBIT', '5.00'], ['CREDIT', '20.00'], ['REVERSAL', '-5.00'])],
    [typed(['DEBIT', '5.00'], ['CREDIT', '20.00'], ['FEE', '2.00'])],
  ])('is kept when the signs do not tell the sides apart', (lines) => {
    const map = mapOf(lines);
    expect(map.directionColumn).toBe('Type');
    const result = importFile(lines, 'USD');
    expect(result.stored.map((row) => row.slice(1))).toEqual([
      [500, 'outflow'],
      [2000, 'inflow'],
    ]);
    expect(result.skipped).toHaveLength(1);
  });

  it.each([
    [typed(['DEBIT', '-5.00'], ['CREDIT', '20.00'], ['FEE', '-2.00']), 'inflow' as const],
    [typed(['DEBIT', '5.00'], ['CREDIT', '-20.00'], ['FEE', '2.00']), 'outflow' as const],
  ])('is left out when they do, and the answer %#', (lines, answer) => {
    const map = mapOf(lines);
    expect([map.directionColumn, map.unsignedAs]).toEqual([null, null]);
    expect(saved(lines, answer)).toEqual([
      [500, 'outflow'],
      [2000, 'inflow'],
      [200, 'outflow'],
    ]);
  });
});
