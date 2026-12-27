import { describe, expect, it } from 'vitest';

import {
  type Account,
  type CurrencyCode,
  type CurrencyInfo,
  createCurrencyRegistry,
  EMPTY_EQUIVALENT,
  equivalentCurrencies,
  equivalentProblem,
  keepEquivalentOnAccountChange,
  type Money,
  parseEquivalent,
} from '../..';

const registry = (() => {
  const made = createCurrencyRegistry();
  if (!made.ok) throw new Error('registry');
  return made.value;
})();
const code = (c: string) => c as CurrencyCode;
const info = (c: CurrencyCode): CurrencyInfo => {
  const found = registry.find(c);
  if (!found.ok) throw new Error(c);
  return found.value;
};
const account = (currency: string) => ({ currency: code(currency) }) as Account;

describe('parseEquivalent', () => {
  it('is null when both are empty', () => {
    expect(parseEquivalent(EMPTY_EQUIVALENT, code('CAD'), info)).toEqual({ ok: true, value: null });
  });

  it('reads an amount in the other currency into Money', () => {
    const draft = { amountText: '12.50', currency: code('USD') };
    expect(parseEquivalent(draft, code('CAD'), info)).toEqual({
      ok: true,
      value: { amount: 1250, currency: 'USD' },
    });
  });

  it('refuses a half-set Equivalent', () => {
    expect(parseEquivalent({ amountText: '5', currency: null }, code('CAD'), info)).toEqual({
      ok: false,
      error: 'half-set',
    });
    expect(parseEquivalent({ amountText: ' ', currency: code('USD') }, code('CAD'), info)).toEqual({
      ok: false,
      error: 'half-set',
    });
  });

  it("refuses the Entry's own currency", () => {
    const draft = { amountText: '5', currency: code('CAD') };
    expect(parseEquivalent(draft, code('CAD'), info)).toEqual({
      ok: false,
      error: 'same-currency',
    });
  });

  it('refuses zero and negative amounts', () => {
    for (const text of ['0', '0.00', '-3']) {
      const draft = { amountText: text, currency: code('USD') };
      expect(parseEquivalent(draft, code('CAD'), info)).toEqual({
        ok: false,
        error: 'not-positive',
      });
    }
  });

  it('carries the amount code, such as too many decimals for the currency', () => {
    const draft = { amountText: '1.234', currency: code('USD') };
    expect(parseEquivalent(draft, code('CAD'), info)).toEqual({
      ok: false,
      error: { kind: 'amount', code: 'too-many-decimals' },
    });
    const yen = { amountText: '1.5', currency: code('JPY') };
    expect(parseEquivalent(yen, code('CAD'), info)).toEqual({
      ok: false,
      error: { kind: 'amount', code: 'too-many-decimals' },
    });
  });

  it('uses custom NumberMarks when provided', () => {
    const euroMarks = { decimal: ',', thousands: '.' };
    expect(
      parseEquivalent(
        { amountText: '1.234,50', currency: code('USD') },
        code('CAD'),
        info,
        euroMarks,
      ),
    ).toEqual({
      ok: true,
      value: { amount: 123450, currency: 'USD' },
    });
  });
});

describe('equivalentProblem', () => {
  const money = (amount: number, currency: string) =>
    ({ amount, currency: code(currency) }) as Money;

  it('accepts a positive amount in another currency', () => {
    expect(equivalentProblem(money(1, 'USD'), code('CAD'))).toBeNull();
  });

  it("names the Entry's own currency first, then an amount that is not positive", () => {
    expect(equivalentProblem(money(0, 'CAD'), code('CAD'))).toBe('same-currency');
    expect(equivalentProblem(money(0, 'USD'), code('CAD'))).toBe('not-positive');
  });
});

describe('keepEquivalentOnAccountChange', () => {
  it('clears the currency, keeping the typed amount, when it clashes with the Account', () => {
    const draft = { amountText: '9', currency: code('USD') };
    expect(keepEquivalentOnAccountChange(draft, account('USD'))).toEqual({
      amountText: '9',
      currency: null,
    });
  });

  it('leaves a draft that does not clash alone', () => {
    const draft = { amountText: '9', currency: code('USD') };
    expect(keepEquivalentOnAccountChange(draft, account('CAD'))).toBe(draft);
  });
});

describe('equivalentCurrencies', () => {
  it("lists every currency but the Entry's own", () => {
    const all = [code('CAD'), code('USD'), code('EUR')];
    expect(equivalentCurrencies(all, code('CAD'))).toEqual(['USD', 'EUR']);
  });
});
