import { describe, expect, it } from 'vitest';
import {
  amountFieldText,
  currencyInfoFor,
  currencyLookup,
  DEFAULT_FORMATTING_SETTINGS,
  evaluateAmountExpression,
  formatMoneyDisplay,
  registryWithFallback,
  type CurrencyCode,
  type CurrencyInfo,
  type NumberMarks,
} from '../..';

const DOT: NumberMarks = { decimal: '.', thousands: ',' };
const COMMA: NumberMarks = { decimal: ',', thousands: '.' };
const SPACE: NumberMarks = { decimal: '.', thousands: ' ' };
const SPACE_COMMA: NumberMarks = { decimal: ',', thousands: ' ' };
const NONE: NumberMarks = { decimal: '.', thousands: '' };
const FORMATS = [DOT, COMMA, SPACE, SPACE_COMMA, NONE];

const USD = currencyInfoFor('USD' as CurrencyCode);
const custom = (code: string, symbol: string, exponent = 2): CurrencyInfo =>
  currencyLookup(registryWithFallback([{ code, name: code, symbol, exponent }]))(
    code as CurrencyCode,
  );

function pasted(text: string, currency = USD, marks = DOT): number | null {
  const r = evaluateAmountExpression(amountFieldText(text, '', currency, marks), currency, marks);
  return r.ok ? r.value.amount : null;
}

/** The amount as the app shows it, with the marks and the symbol on either side. */
const shown = (amount: number, currency: CurrencyInfo, marks: NumberMarks, symbolFirst: boolean) =>
  formatMoneyDisplay(amount, currency, {
    settings: {
      ...DEFAULT_FORMATTING_SETTINGS,
      customNumberFormat: true,
      thousandsSeparator: marks.thousands,
      decimalSeparator: marks.decimal,
      symbolFirst,
    },
  });

describe('a pasted text that hides a minus, thousands or a date', () => {
  it.each([
    '--12.50',
    '--$12.50',
    '-- 12.50 USD',
    '- $-12.50',
    '\u2212\u221212.50',
    '----12.50',
    '$5 -- $10',
    '10\u2212\u221220',
    '((12.50))',
    '(($12.50))',
    '+(12.50)',
    '\u00ad12.50',
    '20\u00ad5',
    '100\u200b500',
    '12 $K',
    '12$K',
    '12 \u20acK',
    '$K 12',
    'K$ 12',
    '12 USD K',
    '50\uffe0',
    '416 555-1234',
    '+1 416 555-1234',
    '2026 - 12 - 24',
    '2026\u221212\u221224',
  ])('refuses %j in every format', (text) => {
    for (const marks of FORMATS) expect(pasted(text, USD, marks)).toBeNull();
  });

  it.each([
    ['1.500 + 2.500', DOT],
    ['2 x 1.500', SPACE],
    ['$1,250 x 4', COMMA],
    ['$1,250 x 4', SPACE_COMMA],
  ] as const)('refuses %s, a group of the other number format in a sum', (text, marks) => {
    expect(pasted(text, USD, marks)).toBeNull();
  });

  it('still reads sums with a minus or small decimals', () => {
    expect(pasted('20 - 5 - 3')).toBe(1200);
    expect(pasted('0.125 x 8')).toBe(100);
    expect(pasted('(12.50 - 3.20) x 2')).toBe(1860);
  });
});

describe('a Custom Currency with an odd name', () => {
  it.each([
    ['A1', 'A'],
    ['R2', 'R2'],
    ['R2', ''],
    ['K1', 'K'],
    ['GOLD2', 'GOLD'],
    ['T1', 'T1'],
    ['ARAB', '\u062f.\u0625.\u200f'],
    ['FAMILY', '\u{1F468}\u200d\u{1F469}'],
  ])('reads back what the app shows for %s with the symbol "%s"', (code, symbol) => {
    const info = custom(code, symbol);
    for (const marks of FORMATS) {
      for (const symbolFirst of [true, false]) {
        for (const amount of [150, 1250, 125000, 250000, 123456789]) {
          const text = shown(amount, info, marks, symbolFirst);
          expect(pasted(text, info, marks), text).toBe(amount);
        }
      }
    }
  });

  it.each([
    ['R2.50', custom('R2', ''), DOT],
    ['R2 500', custom('R2', ''), SPACE],
    ['GOLD2 500', custom('GOLD2', 'GOLD'), SPACE],
    ['kr.50', custom('KR', ''), DOT],
    ['5\u00d72', custom('TOKEN', '\u00d72'), DOT],
    ['5*2', custom('TOKEN', '*2'), DOT],
    ['5 500x2', custom('500', ''), SPACE],
    ['12k', custom('TOKEN', 'k'), DOT],
    ['12m', custom('TOKEN', 'm'), DOT],
  ])('refuses %s, which reads two ways', (text, currency, marks) => {
    expect(pasted(text, currency, marks)).toBeNull();
  });
});

it.each([
  ['A1', 'A', 3, { decimal: '\u00b7', thousands: ',' }],
  ['K12', 'K', 2, { decimal: '\u00b7', thousands: '' }],
  ['K1', 'K', 2, { decimal: '.', thousands: '\u2019' }],
  ['T1', 'T', 2, { decimal: '.', thousands: '_' }],
] as const)(
  'reads back %s with the symbol %s and unusual marks',
  (code, symbol, exponent, marks) => {
    const info = custom(code, symbol, exponent);
    for (const amount of [1500, 1250, 1250000]) {
      const text = shown(amount, info, marks, true);
      expect(pasted(text, info, marks), text).toBe(amount);
    }
  },
);

it('never reads a symbol like "x2" with an invisible mark as "times 2"', () => {
  const info = custom('TOKEN', 'x2\u200f');
  expect([null, 500]).toContain(pasted('5.00 x2\u200f TOKEN', info));
});

it.each(['\u2060 5', '\u200f 2'])(
  'never takes a digit of the symbol %j into the amount',
  (symbol) => {
    const info = custom('MKE', symbol);
    expect([null, 1250]).toContain(pasted(`${symbol}12.50 MKE`, info));
  },
);

it.each(['+', '-', '\u2212', ''])(
  'never takes a digit of such a symbol after the sign %j',
  (sign) => {
    const info = custom('MKE', '\u200f 01');
    expect([null, 5]).toContain(pasted(`${sign}\u200f 010.05`, info));
  },
);

it('reads an own symbol that starts with an invisible mark and a space', () => {
  expect(pasted('\u200f \u062f12.50 TOKEN', custom('TOKEN', '\u200f \u062f'))).toBe(1250);
});

it.each([' ', '$', '(', '-', '1', '1,'])('refuses a very long text of %j at once', (part) => {
  expect(pasted(`(${part.repeat(20000)}x`)).toBeNull();
});

it('reads a thin space as the thousands mark of the setting', () => {
  const marks = { decimal: '.', thousands: '\u2009' };
  for (const text of [shown(1234567, USD, marks, true), '$12 345.67']) {
    expect(pasted(text, USD, marks), text).toBe(1234567);
  }
});
