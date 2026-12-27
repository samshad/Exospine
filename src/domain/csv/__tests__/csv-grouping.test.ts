import { describe, expect, it } from 'vitest';
import { detectCsvFormat, parseCsvText } from '../index';
import { importFile, readAmount } from './csv-reading-fixtures';

const REFUSED = 'Unable to parse amount';

describe('the thousands marks of a bank amount', () => {
  it.each([
    ['0,500', 'USD', false],
    ['1,2,3.45', 'USD', false],
    ['1,2,3.45', 'USD', true],
    ['1.2.3,45', 'EUR', true],
    ["1'2'3.45", 'CHF', false],
    ['1 2 3,45', 'EUR', true],
    ['1 2 3', 'JPY', false],
    ['1,2345.60', 'USD', false],
  ])('refuses odd groups: %s in %s, decimal comma %s', (text, currency, comma) => {
    expect(readAmount(text, currency, comma)).toBe(REFUSED);
  });

  it.each([
    ['1.500', 'EUR', true, 150000],
    ['1’234.50', 'CHF', false, 123450],
    ['1,00,000', 'INR', false, 10000000],
  ])('reads real groups: %s in %s, decimal comma %s', (text, currency, comma, amount) => {
    expect(readAmount(text, currency, comma)).toBe(amount);
  });

  it.each([
    ['1.500', 'KWD', true],
    ['1,234', 'KWD', false],
  ])('never reads %s in %s a thousand times off, decimal comma %s', (text, currency, comma) => {
    expect(readAmount(text, currency, comma)).toBe(REFUSED);
  });

  it('refuses three decimals in a currency with two, when the dot is the decimal mark', () => {
    expect(readAmount('1.500', 'EUR', false)).toBe(REFUSED);
  });

  it.each([
    ['12.50', 'EUR', true, 1250],
    ['12,50', 'EUR', false, 1250],
    ['1,234.50', 'USD', true, 123450],
    ['1.234,50', 'EUR', false, 123450],
    ['1,00,000.00', 'INR', false, 10000000],
    ["1'234.50", 'CHF', false, 123450],
    ['1 234,50', 'EUR', true, 123450],
    ['1.234.567', 'EUR', false, 123456700],
    ['1.500', 'KWD', false, 1500],
    ['1,234', 'KWD', true, 1234],
    ['1,234.500', 'KWD', false, 1234500],
    ['1,234', 'USD', false, 123400],
    ['20.-', 'CHF', false, 2000],
    ['1,234.-', 'JPY', false, 1234],
  ])('keeps reading %s in %s, decimal comma %s', (text, currency, comma, amount) => {
    expect(readAmount(text, currency, comma)).toBe(amount);
  });
});

describe('the decimal comma option a bank file starts with', () => {
  const file = (mark: string, ...amounts: string[]) => [
    ['Date', 'Description', 'Amount', 'Memo'].join(mark),
    ...amounts.map((a) => ['2026-03-01', 'Row', `"${a}"`, 'x'].join(mark)),
  ];
  const amounts = (lines: string[], currency: string) =>
    importFile(lines, currency).stored.map((row) => row[1]);

  it('reads a semicolon file with dot decimals', () => {
    expect(amounts(file(';', '1.500', '0.750', '1234.500'), 'KWD')).toEqual([1500, 750, 1234500]);
    expect(amounts(file(';', '12.50', '1.234.567'), 'EUR')).toEqual([1250, 123456700]);
  });

  it('reads a comma file with decimal commas', () => {
    expect(amounts(file(',', '1.500', '12,50'), 'EUR')).toEqual([150000, 1250]);
  });

  it('does not take a value date beside debit and credit for an amount', () => {
    const lines = [
      'Date,Value,Description,Debit,Credit',
      '13.03.2026,13.03.2026,Shop,1.250,',
      '14.03.2026,14.03.2026,Refund,,1.500',
    ];
    expect(amounts(lines, 'KWD')).toEqual([1250, 1500]);
  });

  it('keeps the option of the separator when no amount settles it', () => {
    expect(amounts(file(';', '1.500'), 'EUR')).toEqual([150000]);
    expect(amounts(file(',', '1,500'), 'USD')).toEqual([150000]);
  });
});

describe('the preselected option and a cell whose mark is clear in itself', () => {
  it.each([
    ['1.234,56', 'EUR', true, 123456],
    ['1,234.56', 'USD', false, 123456],
    ['12,50', 'EUR', true, 1250],
    ['0.500', 'KWD', false, 500],
    ['1.234.567', 'EUR', true, 123456700],
    ['1,234,567', 'USD', false, 123456700],
    ['1.234,-', 'EUR', true, 123400],
    ['1.234,-', 'KWD', true, 1234000],
    ['1,234.-', 'USD', false, 123400],
  ])('agree about %s in %s: decimal comma %s', (text, currency, comma, amount) => {
    for (const mark of [',', ';']) {
      const lines = [['Date', 'Amount'].join(mark), ['2026-03-01', `"${text}"`].join(mark)];
      const table = parseCsvText(lines.join('\n'));
      expect(table.ok && detectCsvFormat(table.value).bankMap.decimalComma).toBe(comma);
    }
    expect(readAmount(text, currency, true)).toBe(amount);
    expect(readAmount(text, currency, false)).toBe(amount);
  });
});

describe('the amounts of an Exospine file', () => {
  const v1 = (mark: string, amount: string) => [
    ['account', 'amount', 'currency', 'date', 'kind'].join(mark),
    ['Cash', `"${amount}"`, '', '2026-03-01', 'standard'].join(mark),
  ];
  const preV1 = (mark: string, amount: string) => [
    ['account', 'amount', 'currency', 'date', 'hst_rate'].join(mark),
    ['Cash', `"${amount}"`, '', '2026-03-01', ''].join(mark),
  ];

  it.each([
    ['1.500', 'KWD', 1500],
    ['-1234.500', 'KWD', 1234500],
    ['1234.50', 'USD', 123450],
    ['0.234.567', 'USD', 23456700],
  ])('reads %s in %s as today, also when saved with semicolons', (text, currency, amount) => {
    for (const file of [v1, preV1]) {
      for (const mark of [',', ';']) {
        expect(importFile(file(mark, text), currency).stored.map((row) => row[1])).toEqual([
          amount,
        ]);
      }
    }
  });
});
