import { describe, expect, it } from 'vitest';

import {
  amountMessage,
  createCurrencyRegistry,
  type CurrencyInfo,
  DEFAULT_MARKS,
  evaluateAmountExpression,
  formatAmount,
  type NumberMarks,
  parseAmount,
  parseCurrencyCode,
  parseEquivalent,
  parseLimitInput,
} from '../..';
import { must } from '../../entries/__tests__/transfer-fixtures';

const registry = must(createCurrencyRegistry());
const info = (code: string): CurrencyInfo => must(registry.find(must(parseCurrencyCode(code))));
const CAD = info('CAD');
const DOT_COMMA: NumberMarks = { thousands: '.', decimal: ',' };
const FORMATS: [string, NumberMarks][] = [
  ['a comma', DEFAULT_MARKS],
  ['a dot', DOT_COMMA],
  ['a space', { thousands: ' ', decimal: ',' }],
  ['a no-break space', { thousands: '\u00a0', decimal: ',' }],
  ['an apostrophe', { thousands: "'", decimal: '.' }],
];

const sum = (text: string, marks = DEFAULT_MARKS, currency = CAD) =>
  evaluateAmountExpression(text, currency, marks);
const REFUSED = { ok: false, error: 'not-a-number' };

/** Written with T for the thousands mark and D for the decimal mark. */
const inMarks = (text: string, marks: NumberMarks) =>
  text.replaceAll('T', marks.thousands).replaceAll('D', marks.decimal);

const ODD = [
  '12T50',
  '1T5',
  '1T2345',
  '1T234T56',
  '12T34T56',
  '123T45T678',
  '0T500',
  '00T500',
  '1D234T50',
  '1TT234',
  '1T234TD5',
];
const GOOD: [string, number][] = [
  ['1T234', 123400],
  ['1T234T567D50', 123456750],
  ['12T34T567', 123456700],
  ['1T00T000', 10000000],
  ['12T345D6', 1234560],
  ['1234D5', 123450],
  ['0D05', 5],
  ['D5', 50],
];

describe.each(FORMATS)('a typed amount with %s as thousands mark', (_name, marks) => {
  it.each(ODD)('refuses %s, alone and in a sum', (shape) => {
    const text = inMarks(shape, marks);
    expect(parseAmount(text, CAD, marks)).toEqual(REFUSED);
    for (const typed of [text, `+${text}`, `-${text}`, `5+${text}`, `${text} + 5`, `(${text})*2`])
      expect(sum(typed, marks), typed).toEqual(REFUSED);
  });

  it('refuses a mark at the start', () => {
    // Around a whole text, a space is only a space.
    if (/\s/.test(marks.thousands)) return;
    expect(parseAmount(inMarks('T123', marks), CAD, marks)).toEqual(REFUSED);
    expect(sum(inMarks('5+T123', marks), marks)).toEqual(REFUSED);
  });

  it.each(GOOD)('reads %s, alone and in a sum', (shape, amount) => {
    const text = inMarks(shape, marks);
    expect(parseAmount(text, CAD, marks)).toEqual({ ok: true, value: amount });
    for (const typed of [`5+${text}`, ` ${text}  + 5 `, `( ${text} ) + 5`])
      expect(sum(typed, marks), typed).toMatchObject({ ok: true, value: { amount: amount + 500 } });
  });

  it('reads back every written amount', () => {
    for (const code of ['CAD', 'JPY', 'KWD'])
      for (const amount of [1, 99, 1250, 123456, 9007199254740991]) {
        const currency = info(code);
        const text = formatAmount(amount, currency, marks);
        expect(parseAmount(text, currency, marks)).toEqual({ ok: true, value: amount });
      }
  });
});

describe('a typed amount', () => {
  it('refuses a space or a foreign mark inside a number of a sum', () => {
    for (const text of ['1 2+3', '3+1 2', '1 234+5', '1. 5+3', '1.234,50+1'])
      expect(sum(text), text).toEqual(REFUSED);
    expect(sum('12.50', DOT_COMMA)).toEqual(REFUSED);
    expect(sum('5+12.50', DOT_COMMA)).toEqual(REFUSED);
  });

  it('keeps 1,500 a thousand and a half in a currency with three decimals', () => {
    expect(parseAmount('1,500', info('KWD'))).toEqual({ ok: true, value: 1500000 });
  });

  it('is refused as a Budget limit and as an Equivalent', () => {
    for (const mode of ['fixed', 'percentage'] as const)
      expect(parseLimitInput('12,50', mode, CAD).ok).toBe(false);
    const draft = { amountText: '12,50', currency: info('USD').code };
    expect(parseEquivalent(draft, CAD.code, () => info('USD'))).toEqual({
      ok: false,
      error: { kind: 'amount', code: 'not-a-number' },
    });
  });

  it('gets the example sum in the marks of the person', () => {
    expect(amountMessage('not-a-number', CAD, DEFAULT_MARKS)).toBe(
      'Enter a number, or a sum like 12.50+3.20',
    );
    expect(amountMessage('not-a-number', CAD, DOT_COMMA)).toBe(
      'Enter a number, or a sum like 12,50+3,20',
    );
  });
});
