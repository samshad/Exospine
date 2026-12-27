import {
  type CurrencyCode,
  type CurrencyInfo,
  currencyInfoFor,
  currencyLookup,
  DEFAULT_FORMATTING_SETTINGS,
  evaluateAmountExpression,
  formatMoneyDisplay,
  type FormattingSettings,
  ISO_CURRENCIES,
  type NumberMarks,
  registryWithFallback,
  resolveNumberMarks,
} from '@/domain';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { useState } from 'react';
import { afterEach, describe, expect, it } from 'vitest';

import { AmountInput } from '../AmountInput';

const DOT: NumberMarks = { decimal: '.', thousands: ',' };
const COMMA: NumberMarks = { decimal: ',', thousands: '.' };
const iso = (code: string) => currencyInfoFor(code as CurrencyCode);
const custom = (code: string, symbol: string, exponent = 2): CurrencyInfo =>
  currencyLookup(registryWithFallback([{ code, name: code, symbol, exponent }]))(
    code as CurrencyCode,
  );

function Field({ currency, marks }: { currency: CurrencyInfo; marks: NumberMarks }) {
  const [value, setValue] = useState('');
  return <AmountInput id="a" value={value} onChange={setValue} currency={currency} marks={marks} />;
}

const input = () => screen.getByLabelText<HTMLInputElement>('Amount');

/** What the form reads from the field: Minor Units, or the reason it is refused. */
function read(currency: CurrencyInfo, marks: NumberMarks) {
  const r = evaluateAmountExpression(input().value, currency, marks);
  return r.ok ? r.value.amount : r.error;
}

/** The currency whose code the text names, or USD: another code would be refused by itself. */
const named = (text: string) =>
  iso(
    ISO_CURRENCIES.find((c) => new RegExp(`(?<![a-z])${c.code}(?![a-z])`, 'i').test(text))?.code ??
      'USD',
  );

function pasted(text: string, currency = named(text), marks = DOT) {
  cleanup();
  render(<Field currency={currency} marks={marks} />);
  fireEvent.change(input(), { target: { value: text } });
  return read(currency, marks);
}

async function typed(text: string, currency = iso('USD')) {
  const user = userEvent.setup();
  render(<Field currency={currency} marks={DOT} />);
  await user.type(input(), text);
  return read(currency, DOT);
}

afterEach(cleanup);

describe('AmountInput takes an amount copied from the screen', () => {
  it.each([
    ['+$12.50', 1250],
    ['+\u2060$12.50 USD', 1250],
    ['+12.50+3.20', 1570],
    ['$12,345.67 MXN', 1234567],
    ['+$12,345.67 MXN', 1234567],
    ['12,345.67 $ MXN', 1234567],
    ['12.50 mxn', 1250],
    ['$12.50 MXN + $3 MXN', 1550],
    ['3 x $4 MXN', 1200],
    ['kr.12.50 DKK', 1250],
    ['12.50 kr.', 1250],
    ['L. 1,234.50 HNL', 123450],
    ['kr. 50', 5000],
    ["1'234.50 CHF", 123450],
  ])('%s', (text, amount) => {
    expect(pasted(text)).toBe(amount);
  });

  it.each(['100XAF', '100 XAF', 'XAF 100', '+100 F CFA XOF'])('%s, with no decimals', (text) => {
    expect(pasted(text)).toBe(100);
  });

  it('reads a decimal comma', () => {
    expect(pasted('$12.345,67 MXN', iso('MXN'), COMMA)).toBe(1234567);
    expect(pasted('+12.345,67 kr. DKK', iso('DKK'), COMMA)).toBe(1234567);
  });

  it.each([
    ['BTX', 'Ex.'],
    ['XPOINT', 'DX$'],
    ['XX', ''],
    ['1INCH', 'B/.'],
    ['HYPHEN', 'C-'],
    ['GOLDX2', 'R2'],
  ])('reads the Custom Currency %s with the symbol "%s"', (code, symbol) => {
    const info = custom(code, symbol);
    for (const symbolFirst of [true, false]) {
      const settings = { ...DEFAULT_FORMATTING_SETTINGS, symbolFirst };
      const text = formatMoneyDisplay(123456, info, { settings, plusSign: true });
      expect(pasted(text, info), text).toBe(123456);
    }
  });
});

describe('AmountInput reads a no-break space like a normal one', () => {
  const spaces = [' ', '\u00a0', '\u202f'];
  it.each(['\u00a0', '\u202f'])('between number, symbol and code (%j)', (gap) => {
    expect(pasted(`+$${gap}12.50${gap}MXN`)).toBe(1250);
    expect(pasted(`12.50${gap}kr.${gap}DKK`)).toBe(1250);
    expect(pasted(`1+3${gap}XAF${gap}4`)).toBe('not-a-number');
  });

  it.each(spaces)('as the thousands mark, whichever space the setting holds (%j)', (thousands) => {
    const marks = { decimal: ',', thousands };
    for (const gap of spaces) {
      expect(pasted(`+12${gap}345,67${gap}$${gap}MXN`, iso('MXN'), marks)).toBe(1234567);
    }
  });

  it('is still refused inside a number when the thousands mark is no space', () => {
    for (const gap of spaces) expect(pasted(`12${gap}345.67`)).toBe('not-a-number');
  });
});

describe('AmountInput never reads another amount', () => {
  it.each([
    ['2xx5', 'not-a-number'],
    ['2xUSD5', 1000],
    ['3x4', 1200],
    ['3X4', 1200],
    ['100 BTX', 'not-a-number'],
    ['-$12.50 CAD', 'not-above-zero'],
    ['5.50R', 550],
    ['USD.50', 50],
    ['+', 'not-a-number'],
    ['++5', 'not-a-number'],
    ['+-5', 'not-a-number'],
    ['-+5', 'not-a-number'],
  ])('%s gives %s, as before', (text, result) => {
    expect(pasted(text)).toBe(result);
  });

  it.each([
    '2XAF5',
    '1+3 XAF 4',
    '1+3 MXN $4',
    '1+3 CAD MXN 4',
    '5kr.50',
    '$1.00 MXN 2.00',
    '1+5 MXN .5',
  ])('refuses %s, two numbers with a code between them', (text) => {
    expect(pasted(text)).toBe('not-a-number');
  });

  it('still refuses a minus before an amount with an x in its code', () => {
    expect(pasted('-$12.50 MXN')).toBe('not-above-zero');
  });

  it('refuses a doubled x in a currency whose code is XX', () => {
    expect(pasted('2xx5', custom('XX', ''))).toBe('not-a-number');
  });

  it('keeps a lone x as times when the symbol of the currency is x', () => {
    expect(pasted('3x4', custom('BTX', 'x'))).toBe(1200);
  });
});

describe('AmountInput refuses a pasted text that is unclear', () => {
  it.each([
    '$100.00 MXN tax $16.00',
    '+$100.00 CAD, tax $16.00',
    '100.00 CAD, tax 16.00',
    '5 max 3',
    '100 BTX 5',
  ])('%s, an x inside another word', (text) => {
    expect(pasted(text)).toBe('not-a-number');
  });

  it.each(['kr.50', 'Fr.50', 'R.50', '1+R.50', 'kr.1,250'])('%s, 50 or 0.50', (text) => {
    expect(pasted(text)).toBe('not-a-number');
  });

  it('but the dot of a symbol is clear without decimals or with a decimal comma', () => {
    expect(pasted('kr.50', iso('ISK'))).toBe(50);
    expect(pasted('kr.50', iso('DKK'), COMMA)).toBe(5000);
  });

  const spaced: NumberMarks = { decimal: '.', thousands: ' ' };
  it.each([
    '100 CAD 500',
    '$100 MXN $500',
    '100.00 CAD 16.00',
    '100 $ 500',
    '100$500',
    '100 and 500',
    '100 a 500',
    '100; 500',
    '100\u2013500',
    '5R.50',
    '$5 + $3 $4',
  ])('%s, two amounts', (text) => {
    for (const marks of [DOT, COMMA, spaced]) {
      expect(pasted(text, named(text), marks)).toBe('not-a-number');
    }
  });

  it.each(['', ' '])('but takes a comma that groups digits, thousands mark %j', (thousands) => {
    const marks = { decimal: '.', thousands };
    expect(pasted('$1,234.50 USD', iso('USD'), marks)).toBe(123450);
    expect(pasted('1,234,567.50', iso('USD'), marks)).toBe(123456750);
    expect(pasted('12,50', iso('USD'), marks)).toBe('not-a-number');
    expect(pasted('100, 500', iso('USD'), marks)).toBe('not-a-number');
  });

  it.each([
    ['1.50', 'R.50'],
    ['100,500', '100$500'],
  ])('over %s, one character apart: %s', async (first, text) => {
    const user = userEvent.setup();
    render(<Field currency={iso('USD')} marks={DOT} />);
    await user.type(input(), first);
    input().select();
    await user.paste(text);
    expect(read(iso('USD'), DOT)).toBe('not-a-number');
  });

  it('over an amount that is already there', async () => {
    const user = userEvent.setup();
    render(<Field currency={iso('CAD')} marks={spaced} />);
    await user.type(input(), '123456789012');
    await user.clear(input());
    await user.type(input(), '123456789012');
    input().select();
    await user.paste('100 CAD 500');
    expect(read(iso('CAD'), spaced)).toBe('not-a-number');
    // One more key does not turn the refused text into an amount.
    await user.type(input(), '1');
    expect(read(iso('CAD'), spaced)).toBe('not-a-number');
  });
});

describe('AmountInput, a symbol that ends in a dot', () => {
  it.each([0, 2])('reads back what the app shows with %i decimals', (exponent) => {
    const info = custom('DOTTY', 'Ex.', exponent);
    for (const symbolFirst of [true, false]) {
      for (const amount of [5, 50, 1234, 1234567]) {
        const settings = { ...DEFAULT_FORMATTING_SETTINGS, symbolFirst };
        const text = formatMoneyDisplay(amount, info, { settings });
        expect(pasted(text, info), text).toBe(amount);
      }
    }
  });
});

describe('AmountInput, key by key', () => {
  it.each([
    ['3xc4', 1200],
    ['2xx5', 'not-a-number'],
    ['3x4', 1200],
    ['+12.50', 1250],
    ['12.50 usd', 1250],
    // The x stands alone while the code is half typed, so it is "times" and nothing follows it.
    ['100 mxn', 'not-a-number'],
  ])('%s gives %s', async (text, result) => {
    expect(await typed(text)).toBe(result);
  });
});

describe('AmountInput, one key inside an amount', () => {
  it.each(['a', 'R', '$', ';', '\u{1F600}'])('drops %s and keeps the amount', async (key) => {
    const user = userEvent.setup();
    render(<Field currency={iso('USD')} marks={DOT} />);
    await user.type(input(), '15.50');
    await user.type(input(), key, { initialSelectionStart: 2, initialSelectionEnd: 2 });
    expect(input()).toHaveValue('15.50');
  });

  it('keeps a doubled x typed in a currency whose code is XX', async () => {
    expect(await typed('2xx5', custom('XX', ''))).toBe('not-a-number');
  });
});

describe('AmountInput, every ISO currency', () => {
  const comma = { customNumberFormat: true, thousandsSeparator: '.', decimalSeparator: ',' };
  const space = { customNumberFormat: true, thousandsSeparator: ' ', decimalSeparator: ',' };
  const cases: [string, Partial<FormattingSettings>][] = [
    ['symbol first', {}],
    ['symbol last', { symbolFirst: false }],
    ['decimal comma', comma],
    ['decimal comma, symbol last', { ...comma, symbolFirst: false }],
    ['grouped by a space, symbol last', { ...space, symbolFirst: false }],
  ];
  it.each(cases)('reads back what the app shows: %s', (_name, change) => {
    const settings = { ...DEFAULT_FORMATTING_SETTINGS, ...change };
    const marks = resolveNumberMarks(settings);
    const wrong: string[] = [];
    for (const { code } of ISO_CURRENCIES) {
      for (const plusSign of [false, true]) {
        const text = formatMoneyDisplay(1234567, iso(code), { settings, plusSign });
        const got = pasted(text, iso(code), marks);
        if (got !== 1234567) wrong.push(`${text} => ${String(got)}`);
      }
    }
    expect(wrong).toEqual([]);
  });
});
