import { describe, expect, it } from 'vitest';
import {
  amountFieldText,
  currencyInfoFor,
  currencyLookup,
  DEFAULT_FORMATTING_SETTINGS,
  evaluateAmountExpression,
  formatMoneyDisplay,
  formatShortMoney,
  registryWithFallback,
  resolveNumberMarks,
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

const iso = (code: string) => currencyInfoFor(code as CurrencyCode);
const custom = (code: string, symbol: string, exponent = 2): CurrencyInfo =>
  currencyLookup(registryWithFallback([{ code, name: code, symbol, exponent }]))(
    code as CurrencyCode,
  );
const USD = iso('USD');
const JPY = iso('JPY');
const KWD = iso('KWD');

/** What a pasted text is read as: Minor Units, or null when it is refused. */
function pasted(text: string, currency = USD, marks = DOT): number | null {
  const r = evaluateAmountExpression(amountFieldText(text, '', currency, marks), currency, marks);
  return r.ok ? r.value.amount : null;
}

/** The field's text after typing key by key. */
const typed = (text: string, currency = USD, marks = DOT, start = '') =>
  Array.from(text).reduce((held, key) => amountFieldText(held + key, held, currency, marks), start);

describe('a pasted code or symbol that reads as a sum or a number', () => {
  it.each(['X2', 'X10', '2X'])('the code %s is never "times"', (code) => {
    const info = custom(code, '');
    for (const text of [`5 ${code}`, `5${code}`, `5.00 ${code}`, `${code} 5`, `${code}5.00`]) {
      expect([null, 500], text).toContain(pasted(text, info));
      expect([null, 500], text).toContain(pasted(text.toLowerCase(), info));
    }
    expect(pasted(`5.00 ${code} + 3.00 ${code}`, info)).toBeNull();
  });

  it.each(['x5', '2x', '5', '-', '*', '5$', '1,'])('the symbol "%s"', (symbol) => {
    const info = custom('TOKEN', symbol);
    for (const marks of FORMATS) {
      for (const symbolFirst of [true, false]) {
        const settings = {
          ...DEFAULT_FORMATTING_SETTINGS,
          customNumberFormat: true,
          thousandsSeparator: marks.thousands,
          decimalSeparator: marks.decimal,
          symbolFirst,
        };
        const text = formatMoneyDisplay(1250, info, { settings });
        expect([null, 1250], text).toContain(pasted(text, info, marks));
      }
    }
    expect([null, 500]).toContain(pasted(`5 ${symbol}`, info));
    // With no space, "5" and the symbol "5$" are the clear amount 55.
    if (symbol.includes('x')) expect([null, 500]).toContain(pasted(`5${symbol}`, info));
  });

  it('a code of digits only', () => {
    expect(pasted('500 100', custom('100', '', 0), SPACE)).toBeNull();
    expect(pasted('100.00', custom('10', ''))).toBe(10000);
  });

  it('a symbol that starts with a digit does not eat the digits of an amount', () => {
    expect([null, 1500]).toContain(pasted('15$', custom('TOKEN', '5$')));
  });

  it('stays "times" when it is typed, and in every other currency', () => {
    expect(typed('5x2', custom('X2', ''))).toBe('5x2');
    expect(pasted('3x4')).toBe(1200);
    expect(pasted('5 x2')).toBe(1000);
    expect(pasted('5 x 3', custom('X2', ''))).toBe(1500);
  });

  it('stays refused while other keys follow, until the text is clear', () => {
    const info = custom('X2', '');
    const refused = amountFieldText('5 X2', '', info, DOT);
    const longer = typed('+1', info, DOT, refused);
    expect(evaluateAmountExpression(longer, info, DOT).ok).toBe(false);
    expect(amountFieldText(refused.slice(0, -3), refused, info, DOT)).toBe('5');
  });
});

describe('commas and dots in a pasted number', () => {
  it.each([
    ['0,125', USD, SPACE],
    ['0,125', KWD, SPACE],
    ['0.125', USD, COMMA],
    ['0.125', USD, SPACE_COMMA],
    ['1,500', KWD, SPACE],
    ['1.500', KWD, SPACE_COMMA],
    ['1,500', KWD, NONE],
    ['12,50', USD, DOT],
    ['1,5', USD, DOT],
    ['12.50', USD, COMMA],
    ['12.50', JPY, COMMA],
    ['1,234.50', USD, COMMA],
    ['1.234,50', USD, DOT],
    ['1,234 567', USD, SPACE],
    ["5'10", USD, DOT],
    ['1+3 4', USD, DOT],
    ['1+3\t4', USD, SPACE],
  ] as const)('refuses %s', (text, currency, marks) => {
    expect(pasted(text, currency, marks)).toBeNull();
  });

  it.each([
    ['1,234,567.89', USD, SPACE, 123456789],
    ['12,345.67', USD, SPACE, 1234567],
    ['12,345.67', USD, NONE, 1234567],
    ['12.345,67', USD, SPACE_COMMA, 1234567],
    ['1,500', USD, SPACE, 150000],
    ['1,500', JPY, SPACE, 1500],
    ['1,234.500', KWD, SPACE, 1234500],
    ['1,234,567', KWD, SPACE, 1234567000],
    ['1,500', KWD, DOT, 1500000],
    ['0.125', KWD, DOT, 125],
    ['.50', USD, DOT, 50],
    ['12.', USD, DOT, 1200],
    ['₹12,34,567.50', iso('INR'), DOT, 123456750],
    ["CHF 1'234.50", iso('CHF'), DOT, 123450],
    ['CHF 1’234.50', iso('CHF'), DOT, 123450],
    ['12 345,67 €', iso('EUR'), SPACE_COMMA, 1234567],
  ] as const)('reads %s', (text, currency, marks, amount) => {
    expect(pasted(text, currency, marks)).toBe(amount);
  });
});

describe('groups of digits, with every thousands mark', () => {
  it.each([',', '.', ' ', "'", '\u00a0'])('mark %j', (thousands) => {
    const decimal = thousands === '.' ? ',' : '.';
    const marks = { decimal, thousands };
    const read = (text: string) =>
      pasted(
        text.replaceAll(',', 'T').replace('.', decimal).replaceAll('T', thousands),
        USD,
        marks,
      );
    expect(read('1,234')).toBe(123400);
    expect(read('1,234,567.50')).toBe(123456750);
    expect(read('12,50,000')).toBe(125000000);
    expect(read('1,00,000.50')).toBe(10000050);
    for (const text of ['12,50', '1,5', '1,2345', '12,34,56', '1,234,56']) {
      expect(read(text), text).toBeNull();
    }
  });
});

describe('a pasted text that is no amount', () => {
  it.each([
    // Dates and times.
    '2026-12-24',
    '24-12-2026',
    '12/1/20',
    '24.12.2026',
    '24 12 2026',
    'Dec 24, 2026',
    '10:30',
    '5pm',
    // Percentages, short numbers and parts of a unit.
    '12.5%',
    '13 %',
    '$1.5K CAD',
    '1.5K',
    '1.5 K',
    '1.5 K USD',
    '12k',
    '$2.3M CAD',
    '50¢',
    '50c',
    '50p',
    '1e5',
    '1E5',
    // Phone numbers.
    '555-0100',
    '555-123-4567',
    '+1 800-555-0199',
    '+1 800 555 0199',
    '+44 20 7946 0958',
    '(555) 123-4567',
    '0612345678',
    // Negative amounts, as banks write them.
    '($12.50)',
    '(12.50)',
    '\u2013$12.50',
    '\u201312.50',
    '\u2014 $12.50',
    '\u2012$12.50 USD',
    '\u2013($12.50)',
    '-12.50',
    '\u2212$12.50',
    '12.50-',
    // Two amounts.
    '$12.50 $3.20',
    '12.50\t3.20',
    '12.50\n3.20',
    '100\t500',
    '100/500/20',
    '#12 100',
    // Words, in any language.
    'Total $12.50',
    '12.50 dollars',
    '5 thousand',
    '5 mil',
    '5 lakh',
    '50 cents',
  ])('refuses %j in every format and currency', (text) => {
    for (const marks of FORMATS) {
      for (const currency of [USD, JPY, KWD]) {
        expect(pasted(text, currency, marks), `${currency.code} ${marks.thousands}`).toBeNull();
      }
    }
  });
});

describe('a pasted text that names a currency by its code', () => {
  const places = (code: string) => [
    `12.50 ${code}`,
    `12.50${code}`,
    `${code} 12.50`,
    `${code}12.50`,
    `$12.50 ${code}`,
  ];
  it.each([
    ['MXN', USD],
    ['CHF', USD],
    ['USD', iso('MXN')],
    ['USD', custom('GOLDX2', 'R2')],
    ['GOLDX2', USD],
    ['PTS', USD],
  ])('refuses the code %s of another currency', (code, currency) => {
    for (const text of [...places(code), ...places(code.toLowerCase())]) {
      expect(pasted(text, currency), text).toBeNull();
    }
  });

  it.each([
    ['MXN', iso('MXN')],
    ['CHF', iso('CHF')],
    ['PTS', custom('PTS', '')],
    // The own symbol looks like the code of another currency.
    ['CAD', custom('LOCAL', 'CAD')],
  ])('reads the own code or symbol %s', (code, currency) => {
    for (const text of [...places(code), ...places(code.toLowerCase())]) {
      expect(pasted(text, currency), text).toBe(1250);
    }
  });

  it.each(['$12.50', 'kr 12.50', '12.50 kr.', 'Fr. 12.50', '€12.50', 'R 12.50'])(
    'reads %s in a currency with another symbol',
    (text) => {
      expect(pasted(text, iso('GBP'))).toBe(1250);
    },
  );
});

describe('a pasted amount that is clear', () => {
  it.each([
    ['US$12.50', 1250],
    ['C$ 12.50', 1250],
    ['CA$12.50', 1250],
    ['€12.50', 1250],
    ['12.50€', 1250],
    ['12.50 zł', 1250],
    ['USD 12.50', 1250],
    ['usd12.50', 1250],
    ['12.50\n', 1250],
    ['\t$1,234.50\t', 123450],
    ['(2+3)x4', 2000],
    ['12.50 - 3.20', 930],
    ['12.50-3.20', 930],
    ['20-5', 1500],
    ['(12+3)*2', 3000],
    ['(5-3)', 200],
    ['100/4 + 1', 2600],
  ])('%j', (text, amount) => {
    expect(pasted(text)).toBe(amount);
  });

  it('reads the symbol K of a currency, but not a thousand', () => {
    const info = custom('KOIN', 'K');
    expect(pasted('K12.50 KOIN', info)).toBe(1250);
    expect(pasted('12.50 K KOIN', info)).toBe(1250);
    for (const symbolFirst of [true, false]) {
      const settings = { ...DEFAULT_FORMATTING_SETTINGS, symbolFirst };
      expect(pasted(formatShortMoney(150000, info, settings), info)).toBeNull();
    }
    expect(resolveNumberMarks(DEFAULT_FORMATTING_SETTINGS)).toEqual(DOT);
  });
});
