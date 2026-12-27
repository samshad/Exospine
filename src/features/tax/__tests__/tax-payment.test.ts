import { paidLines } from '@/domain';
import { describe, expect, it } from 'vitest';

import type { CurrencyCode, FiledFigure, MinorUnits, TotalAmount } from '@/domain';

import { filing } from '../../../domain/tax/__tests__/tax-filing-fixture';
import { prefillAmount, recordable, type SettlementFiling } from '../model/tax-payment';

const CAD = 'CAD' as CurrencyCode;
const USD = 'USD' as CurrencyCode;
const money = {
  main: CAD,
  format: (currency: CurrencyCode, amount: TotalAmount) => `${currency} ${String(amount)}`,
};

const figure = (net: number, currency = CAD): FiledFigure => ({
  currency,
  collected: Math.max(net, 0) as MinorUnits,
  paid: Math.max(-net, 0) as MinorUnits,
  income: 0 as MinorUnits,
  expenses: 0 as MinorUnits,
});
/** Collected twice the most a number holds exactly: the net reads as too large. */
const huge: FiledFigure = {
  ...figure(0),
  collected: Number.MAX_SAFE_INTEGER as MinorUnits,
  paid: -2 as MinorUnits,
};

const of = (
  figures: readonly FiledFigure[] | null,
  ...paid: readonly (readonly [TotalAmount, CurrencyCode?])[]
): SettlementFiling => ({
  filing: filing('q3', '2026-07-01', '2026-09-30'),
  figures,
  paid: paid.map(([amount, currency = CAD]) => ({ currency, paid: amount })),
});

describe('what a filed period says is paid, and its buttons', () => {
  it.each([
    ['owed', 12000, [], [], ['outflow']],
    ['to get back', -12000, [], [], ['inflow']],
    ['a net of zero', 0, [], [], []],
    ['paid in part', 12000, [10000], ['Paid CAD 10000, CAD 2000 left'], ['outflow']],
    ['paid whole', 12000, [12000], ['Paid CAD 12000'], ['outflow']],
    [
      'paid too much',
      12000,
      [13000],
      ['Paid CAD 13000, CAD 1000 more than owed'],
      ['outflow', 'inflow'],
    ],
    ['zero with money paid', 0, [500], ['Paid CAD 500, CAD 500 more than owed'], ['inflow']],
    [
      'received in part',
      -12000,
      [-10000],
      ['Received CAD 10000, CAD 2000 still to come'],
      ['inflow'],
    ],
    ['received whole', -12000, [-12000], ['Received CAD 12000'], ['inflow']],
    [
      'received too much',
      -12000,
      [-13000],
      ['Received CAD 13000, CAD 1000 more than expected'],
      ['outflow', 'inflow'],
    ],
    ['only a refund of an owed period', 12000, [-500], ['Received CAD 500'], ['outflow']],
    ['only a payment of a refund period', -12000, [500], ['Paid CAD 500'], ['inflow']],
  ] as const)('%s', (_name, net, paid, lines, buttons) => {
    const shown = of([figure(net)], ...paid.map((amount) => [amount] as const));
    expect(paidLines(shown, money)).toEqual(lines);
    expect(recordable(shown)).toEqual(buttons);
  });

  it('has both buttons when currencies go opposite ways, and a line for each', () => {
    const shown = of([figure(-5000, USD), figure(12000)], [10000], [-2000, USD]);
    expect(recordable(shown)).toEqual(['outflow', 'inflow']);
    expect(paidLines(shown, money)).toEqual([
      'Paid CAD 10000, CAD 2000 left',
      'Received USD 2000, USD 3000 still to come',
    ]);
  });

  it('compares nothing in a currency the filing does not hold', () => {
    const shown = of([figure(12000)], [9000, USD]);
    expect(paidLines(shown, money)).toEqual(['Paid USD 9000']);
    expect(recordable(shown)).toEqual(['outflow']);
  });

  it('says only what is paid, with no button, when there are no figures', () => {
    const shown = of(null, [12000], [-500, USD]);
    expect(paidLines(shown, money)).toEqual(['Paid CAD 12000', 'Received USD 500']);
    expect(recordable(shown)).toEqual([]);
  });

  it('does the same with a net that is too large', () => {
    const shown = of([huge], [12000]);
    expect(paidLines(shown, money)).toEqual(['Paid CAD 12000']);
    expect(recordable(shown)).toEqual([]);
  });
});

describe('the amount the window opens with', () => {
  it.each([
    ['all of an owed net', 12000, [], 'outflow', 12000],
    ['all of a refund', -12000, [], 'inflow', 12000],
    ['what is left to pay', 12000, [10000], 'outflow', 2000],
    ['what is still to come', -12000, [-10000], 'inflow', 2000],
    ['nothing once all is paid', 12000, [12000], 'outflow', null],
    ['nothing once all is received', -12000, [-12000], 'inflow', null],
    ['the difference back after paying too much', 12000, [13000], 'inflow', 1000],
    ['nothing more to pay after paying too much', 12000, [13000], 'outflow', null],
    ['the difference to pay back after receiving too much', -12000, [-13000], 'outflow', 1000],
    ['nothing the way the net does not go', 12000, [], 'inflow', null],
  ] as const)('%s', (_name, net, paid, direction, amount) => {
    const shown = of([figure(net)], ...paid.map((one) => [one] as const));
    expect(prefillAmount(shown, CAD, direction)).toBe(amount);
  });

  it('is empty in another currency, with no figures and with a figure too large', () => {
    expect(prefillAmount(of([figure(12000)]), USD, 'outflow')).toBeNull();
    expect(prefillAmount(of(null), CAD, 'outflow')).toBeNull();
    expect(prefillAmount(of([huge]), CAD, 'outflow')).toBeNull();
    expect(prefillAmount(of([figure(12000)], ['too-large']), CAD, 'outflow')).toBeNull();
  });
});
