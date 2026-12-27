import { describe, expect, it } from 'vitest';

import {
  currencySums,
  filteredTotals,
  MAX_MINOR_UNITS,
  minorUnits,
  preTaxTotals,
  sideOfGroup,
  type TotalsGroup,
} from '../..';
import { EUR, USD } from '../../__tests__/standard-entry-fixtures';
import { must } from './transfer-fixtures';
const g = (over: Partial<Omit<TotalsGroup, 'amount'>> & { amount: number }): TotalsGroup => ({
  currency: USD,
  kind: 'standard',
  categoryKind: 'expense',
  direction: 'outflow',
  ...over,
  amount: must(minorUnits(over.amount)),
});

describe('filteredTotals', () => {
  it('gives Income, Expense and Net, with Refunds netting off their Side', () => {
    const [t] = filteredTotals([
      g({ amount: 10_000, categoryKind: 'income', direction: 'inflow' }),
      g({ amount: 1_000, categoryKind: 'income', direction: 'outflow' }),
      g({ amount: 4_000 }),
      g({ amount: 500, direction: 'inflow' }),
    ]);
    expect(t).toMatchObject({ currency: USD, income: 9_000, expense: 3_500, net: 5_500 });
  });

  it('keeps one line per currency', () => {
    const totals = filteredTotals([g({ amount: 100 }), g({ amount: 200, currency: EUR })]);
    expect(totals.map((t) => [t.currency, t.expense])).toEqual([
      [USD, 100],
      [EUR, 200],
    ]);
  });

  it('leaves Transfers out', () => {
    expect(filteredTotals([g({ amount: 900, kind: 'transfer', categoryKind: null })])).toEqual([]);
  });

  it('shows Corrections in and out only when the groups hold some, and never in Net', () => {
    const [plain] = filteredTotals([g({ amount: 100 })]);
    expect(plain).toMatchObject({ correctionsIn: null, correctionsOut: null });
    const [t] = filteredTotals([
      g({ amount: 100 }),
      g({ amount: 700, kind: 'balance-correction', categoryKind: null, direction: 'inflow' }),
    ]);
    expect(t).toMatchObject({ expense: 100, net: -100, correctionsIn: 700, correctionsOut: 0 });
  });

  it('skips an uncategorised Standard Entry', () => {
    expect(filteredTotals([g({ amount: 50, categoryKind: null })])).toEqual([]);
  });
});

describe('filteredTotals too large', () => {
  it('marks Income and Net too large and keeps Expense when one income group is too large', () => {
    const [t] = filteredTotals([
      { ...g({ amount: 1, categoryKind: 'income', direction: 'outflow' }), amount: 'too-large' },
      g({ amount: 4_000 }),
    ]);
    expect(t).toMatchObject({ income: 'too-large', expense: 4_000, net: 'too-large' });
    const [c] = filteredTotals([
      { ...g({ amount: 1, kind: 'balance-correction', categoryKind: null }), amount: 'too-large' },
      g({ amount: 1, kind: 'balance-correction', categoryKind: null, direction: 'inflow' }),
    ]);
    expect(c).toMatchObject({ correctionsOut: 'too-large', correctionsIn: 1 });
  });
});

describe('sideOfGroup', () => {
  it('gives the Side and whether the group is a Refund there', () => {
    expect(sideOfGroup(g({ amount: 5 }))).toEqual({ side: 'expense', refund: false });
    expect(sideOfGroup(g({ amount: 5, direction: 'inflow' }))).toEqual({
      side: 'expense',
      refund: true,
    });
    expect(sideOfGroup(g({ amount: 5, categoryKind: 'income', direction: 'outflow' }))).toEqual({
      side: 'income',
      refund: true,
    });
    expect(sideOfGroup(g({ kind: 'loan-payment', amount: 5 }))).toEqual({
      side: 'expense',
      refund: false,
    });
  });
  it('is null for Transfers, Balance Corrections and no Category Kind', () => {
    expect(sideOfGroup(g({ amount: 5, kind: 'transfer', categoryKind: null }))).toBeNull();
    expect(sideOfGroup(g({ amount: 5, kind: 'balance-correction' }))).toBeNull();
    expect(sideOfGroup(g({ amount: 5, categoryKind: null }))).toBeNull();
  });
  it('gives a loan Principal no Side, even with a Category Kind', () => {
    expect(sideOfGroup(g({ kind: 'loan-principal', amount: 5 }))).toBeNull();
  });
  it('gives a loan forgiveness the Side of its Category', () => {
    expect(sideOfGroup(g({ kind: 'loan-forgiveness', categoryKind: 'income', amount: 5 }))).toEqual(
      {
        side: 'income',
        refund: true,
      },
    );
  });
  it('never calls a too-large amount a Refund', () => {
    expect(sideOfGroup({ ...g({ amount: 1, direction: 'inflow' }), amount: 'too-large' })).toEqual({
      side: 'expense',
      refund: false,
    });
  });
});

describe('filteredTotals loan payments', () => {
  it('counts a loan payment with an Expense Category in Expense', () => {
    const [t] = filteredTotals([g({ kind: 'loan-payment', amount: 500 })]);
    expect(t).toMatchObject({ income: 0, expense: 500, net: -500 });
  });
  it('keeps the row beside a loan payment with no Category, counting only the other one', () => {
    const totals = filteredTotals([
      g({ kind: 'loan-payment', categoryKind: null, direction: 'inflow', amount: 900 }),
      g({ kind: 'loan-payment', amount: 500 }),
    ]);
    expect(totals).toEqual([
      expect.objectContaining({ currency: USD, income: 0, expense: 500, net: -500 }),
    ]);
  });
  it('sums tax per Side in currencySums, a Refund subtracting it, a missing tax as none', () => {
    const sums = currencySums([
      { ...g({ amount: 1_000 }), tax: must(minorUnits(130)) },
      { ...g({ amount: 200, direction: 'inflow' }), tax: must(minorUnits(26)) },
      { ...g({ amount: 5_000, categoryKind: 'income', direction: 'inflow' }) },
    ]).get(USD);
    expect(sums).toMatchObject({ expense: 800n, expenseTax: 104n, income: 5_000n, incomeTax: 0n });
  });
  it('keeps currencySums in first-seen order and Corrections apart', () => {
    const sums = currencySums([
      g({ amount: 1, currency: EUR }),
      g({ amount: 2, kind: 'balance-correction', direction: 'inflow' }),
    ]);
    expect([...sums.keys()]).toEqual([EUR, USD]);
    expect(sums.get(USD)).toMatchObject({ hasCorrections: true, correctionsIn: 2n, expense: 0n });
  });
  it('leaves a loan payment with no Category out of Expense', () => {
    expect(filteredTotals([g({ kind: 'loan-payment', categoryKind: null, amount: 500 })])).toEqual(
      [],
    );
  });
});

describe('preTaxTotals', () => {
  const taxed = (tax: number, over: Parameters<typeof g>[0]): TotalsGroup => ({
    ...g(over),
    tax: must(minorUnits(tax)),
  });

  it('takes each Side’s tax off it, Net their difference, Corrections unchanged', () => {
    const [t] = preTaxTotals([
      taxed(1_300, { amount: 11_300, categoryKind: 'income', direction: 'inflow' }),
      taxed(520, { amount: 4_520 }),
      taxed(130, { amount: 1_130, direction: 'inflow' }),
      g({ amount: 500, kind: 'loan-payment' }),
      taxed(99, { amount: 900, kind: 'transfer', categoryKind: null }),
      g({ amount: 700, kind: 'balance-correction', categoryKind: null, direction: 'inflow' }),
    ]);
    // Expense: (4520 - 1130 + 500) - (520 - 130).
    expect(t).toEqual({
      currency: USD,
      income: 10_000,
      expense: 3_500,
      net: 6_500,
      correctionsIn: 700,
      correctionsOut: 0,
    });
  });

  it.each([
    ['income', 'inflow', { income: 'too-large', expense: 100, net: 'too-large' }],
    ['expense', 'outflow', { income: 0, expense: 'too-large', net: 'too-large' }],
  ] as const)('marks the %s Side and Net too large for a too-large tax sum', (kind, dir, want) => {
    const groups: TotalsGroup[] = [
      { ...g({ amount: 1_000, categoryKind: kind, direction: dir }), tax: 'too-large' },
    ];
    if (kind === 'income') groups.push(g({ amount: 100 }));
    expect(preTaxTotals(groups)[0]).toMatchObject(want);
  });

  it('has the same currencies as the full basis: a tax on money that counts nowhere opens none', () => {
    const groups = [
      taxed(13, { amount: 113, categoryKind: null }),
      taxed(100, { amount: 100, currency: EUR }),
    ];
    expect(filteredTotals(groups).map((t) => [t.currency, t.net])).toEqual([[EUR, -100]]);
    expect(preTaxTotals(groups).map((t) => [t.currency, t.net])).toEqual([[EUR, 0]]);
  });

  const sides = [
    ['income', 'inflow', { income: 'too-large', expense: 0, net: 'too-large' }],
    ['expense', 'outflow', { income: 0, expense: 'too-large', net: 'too-large' }],
  ] as const;

  it.each(sides)(
    'keeps the %s Side and Net too large when its tax would bring a too-large amount sum back',
    (kind, dir, want) => {
      const side = { categoryKind: kind, direction: dir };
      const [t] = preTaxTotals([
        g({ amount: MAX_MINOR_UNITS, ...side }),
        taxed(200, { amount: 100, ...side }),
      ]);
      expect(t).toMatchObject(want);
    },
  );

  it.each(sides)(
    'marks the %s Side and Net too large when taxes that each fit are together too large',
    (kind, dir, want) => {
      const side = { categoryKind: kind, direction: dir };
      const [t] = preTaxTotals([
        taxed(MAX_MINOR_UNITS, { amount: 500, ...side }),
        taxed(100, { amount: 500, ...side }),
      ]);
      expect(t).toMatchObject(want);
    },
  );
});
