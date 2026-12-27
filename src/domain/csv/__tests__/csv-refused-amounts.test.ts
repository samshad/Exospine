import { describe, expect, it } from 'vitest';
import { applyImportEdits } from '../index';
import { planFile } from './csv-reading-fixtures';

function load(lines: readonly string[], currency: string, unsignedAs?: 'inflow' | 'outflow') {
  const answers = unsignedAs ? { unsignedAs } : {};
  const done = applyImportEdits(planFile(lines, currency, answers), {});
  return {
    rows: done.entriesToSave.map((e) => `${e.direction} ${String(e.amount)}`),
    skipped: done.skippedRows,
  };
}

/** What one text in the Amount column gives. */
function read(text: string, currency = 'USD') {
  const file = load(['Date,Description,Amount', `2026-03-01,Shop,"${text}"`], currency);
  return file.rows[0] ?? file.skipped[0]?.replace('Row 2: ', '');
}

const REFUSED = 'Unable to parse amount';
const unclear = (text: string) =>
  `Unclear currency in amount: ${text}. Write its code, such as SEK.`;

describe('amount notations of real banks', () => {
  it.each([
    ['100.00-', 'USD', 'outflow 10000'],
    ['100,00-', 'EUR', 'outflow 10000'],
    ['100.00+', 'USD', 'inflow 10000'],
    ['$-20.00', 'USD', 'outflow 2000'],
    ['$ -12.50', 'USD', 'outflow 1250'],
    ['-$20.00', 'USD', 'outflow 2000'],
    ['USD -20.00', 'USD', 'outflow 2000'],
    ['EUR -12,50', 'EUR', 'outflow 1250'],
    ['$(12.50)', 'USD', 'outflow 1250'],
    ['12.50- EUR', 'EUR', 'outflow 1250'],
    ['12.50 EUR-', 'EUR', 'outflow 1250'],
    ['12.50-€', 'EUR', 'outflow 1250'],
    ['CHF-12.50', 'CHF', 'outflow 1250'],
    ['1500-', 'JPY', 'outflow 1500'],
    ['12.500-', 'KWD', 'outflow 12500'],
    ['12.500 CR', 'KWD', 'inflow 12500'],
    ['1.500 DR', 'JPY', 'outflow 1500'],
    ['12,50 CR', 'KWD', 'inflow 12500'],
    ['12.50EUR', 'EUR', 'inflow 1250'],
    ['EUR12.50', 'EUR', 'inflow 1250'],
    ['EUR−12,50', 'EUR', 'outflow 1250'],
    ['12.50 CR', 'USD', 'inflow 1250'],
    ['12,50 DR', 'EUR', 'outflow 1250'],
    ['12.50CR', 'USD', 'inflow 1250'],
    ['12.50 Dr.', 'INR', 'outflow 1250'],
    ['12.50(Cr)', 'INR', 'inflow 1250'],
    ['₹12.50 Cr', 'INR', 'inflow 1250'],
    ['INR 12.50 Cr', 'INR', 'inflow 1250'],
    ['-12.50 DR', 'USD', 'outflow 1250'],
    ['12.50 SCR', 'SCR', 'inflow 1250'],
    ['(12.50)', 'USD', 'outflow 1250'],
    ['($12.50)', 'USD', 'outflow 1250'],
    ['(-12.50)', 'USD', 'outflow 1250'],
    ['20.-', 'CHF', 'inflow 2000'],
    ['-20.-', 'CHF', 'outflow 2000'],
    ['20,-', 'EUR', 'inflow 2000'],
    ['CHF 20.-', 'CHF', 'inflow 2000'],
    ['20.- CHF', 'CHF', 'inflow 2000'],
    ['1.500,-', 'JPY', 'inflow 1500'],
    ['-kr 12,50', 'SEK', 'outflow 1250'],
    ['12,50 kr', 'NOK', 'inflow 1250'],
    ['12,50 Kr.', 'DKK', 'inflow 1250'],
    ['1.500 kr.', 'ISK', 'inflow 1500'],
    ['kr -12,50', 'SEK', 'outflow 1250'],
  ])('reads %s in %s as %s', (text, currency, expected) => {
    expect(read(text, currency)).toBe(expected);
  });

  it.each([
    ['-12.50-', 'USD'],
    ['--12.50', 'USD'],
    ['-$-12.50', 'USD'],
    ['-$(12.50)', 'USD'],
    ['(12.50)-', 'USD'],
    ['-12.50 CR', 'USD'],
    ['(12.50) CR', 'USD'],
    ['+12.50 DR', 'USD'],
    ['CR', 'USD'],
    ['100,--', 'EUR'],
    ['CHF 100.--', 'CHF'],
    ['100,-- EUR', 'EUR'],
    ['100,- -', 'EUR'],
  ])('refuses %s in %s', (text, currency) => {
    expect(read(text, currency)).toBe(REFUSED);
  });

  it('takes kr for a krona or krone only', () => {
    expect(read('12,50 kr', 'USD')).toBe(unclear('12,50 kr'));
  });
});

describe('a CR or DR mark beside another direction', () => {
  it('reads a mark that agrees with its debit or credit column, and refuses the opposite', () => {
    const file = load(
      [
        'Date,Description,Debit,Credit',
        '2026-03-01,Shop,12.50 DR,',
        '2026-03-02,Pay,,9.00 CR',
        '2026-03-03,Shop,12.50 CR,',
        '2026-03-04,Pay,,9.00 DR',
      ],
      'INR',
    );
    expect(file.rows).toEqual(['outflow 1250', 'inflow 900']);
    expect(file.skipped).toEqual([
      'Row 4: Unreadable direction: 12.50 CR',
      'Row 5: Unreadable direction: 9.00 DR',
    ]);
  });

  it('reads a Direction column, with a dot too, and refuses one against the mark', () => {
    const file = load(
      [
        'Date,Narration,Amount,Dr/Cr',
        '2026-03-01,Shop,12.50,Dr.',
        '2026-03-02,Pay,9.00,Cr.',
        '2026-03-03,Shop,12.50 CR,DR',
        '2026-03-04,Pay,9.00 CR,CR',
      ],
      'INR',
    );
    expect(file.rows).toEqual(['outflow 1250', 'inflow 900', 'inflow 900']);
    expect(file.skipped).toEqual(['Row 4: Unreadable direction: 12.50 CR']);
  });
});

describe('the answer for amounts without a minus', () => {
  const card = ['Date,Description,Amount', '2026-03-01,Grocer,45.00', '2026-03-02,Pay,20.00 CR'];

  it.each([
    ['inflow', ['inflow 4500', 'inflow 2000']],
    ['outflow', ['outflow 4500', 'inflow 2000']],
  ] as const)('%s never turns a marked amount', (answer, rows) => {
    expect(load(card, 'USD', answer).rows).toEqual(rows);
  });
});
