import { describe, expect, it } from 'vitest';

import {
  amountTextInMarks,
  createCurrencyRegistry,
  type CurrencyInfo,
  isAmountSyntax,
  type NumberMarks,
  parseCurrencyCode,
  parseTolerantAmount,
} from '../..';
import { must } from '../../entries/__tests__/transfer-fixtures';

const registry = must(createCurrencyRegistry());
const info = (code: string): CurrencyInfo => must(registry.find(must(parseCurrencyCode(code))));
const CURRENCIES = ['USD', 'KWD', 'JPY'].map(info);

const COMMA_DOT: NumberMarks = { thousands: ',', decimal: '.' };
const DOT_COMMA: NumberMarks = { thousands: '.', decimal: ',' };
const SPACE_COMMA: NumberMarks = { thousands: ' ', decimal: ',' };
const CUSTOM: NumberMarks = { thousands: "'", decimal: '.' };
const NO_THOUSANDS: NumberMarks = { thousands: '', decimal: ',' };
const ALL_MARKS = [COMMA_DOT, DOT_COMMA, SPACE_COMMA, CUSTOM, NO_THOUSANDS];

/** Every text of up to five of these signs. */
function texts(): string[] {
  const signs = ['1', '0', '.', ',', ' ', "'", 'x'];
  let last = [''];
  const all: string[] = [];
  for (let length = 1; length <= 5; length++) {
    last = last.flatMap((text) => signs.map((sign) => text + sign));
    all.push(...last);
  }
  return [...all, '1.234,50', '1,234.50', '1 234,50', "1'234.50", '1.234.567,5', '12,34,567.8'];
}

const readings = (text: string, marks: NumberMarks) =>
  CURRENCIES.map((currency) => {
    const read = parseTolerantAmount(text, currency, marks);
    return read.ok ? String(read.value) : 'no';
  }).join(' ');

describe('amountTextInMarks', () => {
  it('keeps the reading of every text under every pair of marks', () => {
    const changed: string[] = [];
    for (const text of texts()) {
      for (const from of ALL_MARKS) {
        const before = readings(text, from);
        for (const to of ALL_MARKS) {
          const after = amountTextInMarks(text, from, to);
          if (readings(after, to) !== before) changed.push(`${text} => ${after}`);
        }
      }
    }
    expect(changed).toEqual([]);
  });

  it('writes the marks of today', () => {
    expect(amountTextInMarks('1.234,50', DOT_COMMA, COMMA_DOT)).toBe('1,234.50');
    expect(amountTextInMarks('1.234,50', DOT_COMMA, SPACE_COMMA)).toBe('1 234,50');
    expect(amountTextInMarks('1.234,50', DOT_COMMA, CUSTOM)).toBe("1'234.50");
    expect(amountTextInMarks(' 50.00 ', COMMA_DOT, DOT_COMMA)).toBe('50,00');
  });

  it('leaves the thousands marks out where there is none today', () => {
    expect(amountTextInMarks('1.234,50', DOT_COMMA, NO_THOUSANDS)).toBe('1234,50');
    expect(amountTextInMarks('1234,50', NO_THOUSANDS, COMMA_DOT)).toBe('1234.50');
  });

  it('a text that did not read never starts to read', () => {
    expect(amountTextInMarks('50.00', SPACE_COMMA, COMMA_DOT)).toBe('50/00');
    expect(amountTextInMarks('1 234', COMMA_DOT, SPACE_COMMA)).toBe('1/234');
    expect(amountTextInMarks('1.234,50', SPACE_COMMA, COMMA_DOT)).toBe('1/234.50');
    expect(amountTextInMarks('1.234,50', CUSTOM, COMMA_DOT)).toBe('1.234/50');
    for (const text of texts()) {
      for (const from of ALL_MARKS) {
        if (isAmountSyntax(text, from)) continue;
        for (const to of ALL_MARKS) {
          expect(isAmountSyntax(amountTextInMarks(text, from, to), to)).toBe(false);
        }
      }
    }
  });

  it('thousands marks in odd places are dropped', () => {
    expect(amountTextInMarks('50,00', COMMA_DOT, DOT_COMMA)).toBe('5000');
    expect(amountTextInMarks('50.00', DOT_COMMA, COMMA_DOT)).toBe('5000');
    expect(amountTextInMarks('1.234,50', COMMA_DOT, DOT_COMMA)).toBe('1,23450');
    expect(amountTextInMarks('1,234', COMMA_DOT, DOT_COMMA)).toBe('1.234');
  });
});
