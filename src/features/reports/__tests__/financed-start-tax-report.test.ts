import {
  type BookId,
  type CategoryId,
  currencyInfoFor,
  DEFAULT_FORMATTING_SETTINGS,
  DEFAULT_MARKS,
  type Entry,
  formatMoneyDisplay,
  type TaxTotalsGroup,
  taxPeriodTotals,
} from '@/domain';
import { describe, expect, it } from 'vitest';

import type { BreakdownNames } from '../model/breakdown-view';
import { breakdownRows, byBookRows } from '../model/tax-report-breakdowns';
import { taxSplits } from '../model/tax-report-charts';
import { taxedEntryRow } from '../model/taxed-entry-row';

const SHOP = 'shop' as BookId;
const COSTS = 'costs' as CategoryId;
const names = {
  books: [{ id: SHOP, name: 'Shop', kind: 'business' }],
  categories: [{ id: COSTS, name: 'Costs', kind: 'expense', parentId: null, deletedAt: null }],
  accounts: [],
  marks: DEFAULT_MARKS,
} as unknown as BreakdownNames;

/** What the ledger read gives for a financed start alone: amount 0, tax 150.00. */
const group = {
  currency: 'CAD',
  kind: 'loan-principal',
  categoryKind: 'expense',
  direction: 'inflow',
  amount: 0,
  tax: 15000,
  purchaseTax: true,
  month: '2026-01-01',
  categoryId: COSTS,
  subcategoryId: null,
  accountId: null,
  bookId: SHOP,
  taxLabel: 'HST',
  taxRate: 15000,
  hasTax: true,
  count: 1,
} as unknown as TaxTotalsGroup;

const money = (amount: unknown): string => String(amount);

describe('the Tax Report of a currency whose only row is a financed start (#710)', () => {
  const [block] = taxPeriodTotals([group], 'business', names.books, names.categories);

  it('has the block, its cost below nothing and its tax paid', () => {
    expect(block?.figures).toMatchObject({ expensesPreTax: -15000, taxPaid: 15000 });
  });

  it('shows the negative cost in the tables, neither hidden nor turned positive', () => {
    if (block === undefined) throw new Error('no block');
    const rows = JSON.stringify([
      breakdownRows(block, names, money, true),
      byBookRows(block, names, money),
    ]);
    expect(rows).toContain('-15000');
    expect(rows).toContain('Costs');
    // The expense side itself: its cost before tax, its total and its Category, not only the net tax.
    const expense = breakdownRows(block, names, money, true)[1];
    const costs = expense?.children?.[0];
    expect(expense?.figures.map((figure) => figure.value)).toContain('-15000');
    expect(costs?.figures.map((figure) => figure.value)).toContain('-15000');
  });

  it('draws no ring of a part below nothing', () => {
    if (block === undefined) throw new Error('no block');
    const [income, net] = taxSplits(block.figures, { showsReturn: true } as never, money);
    expect(income?.emptyText).not.toBeNull();
    expect(net?.parts.map((part) => part.value)).toEqual([0, 15000]);
  });

  it('lists it as -150.00 before tax with tax 150.00', () => {
    const entry = {
      id: 'start',
      kind: 'loan-principal',
      amount: 115000,
      currency: 'CAD',
      taxAmount: 15000,
      taxRate: 15000,
      taxLabel: 'HST',
      title: 'Gear',
      occurredOn: '2026-01-10',
      bookId: SHOP,
    } as unknown as Entry;
    const settings = DEFAULT_FORMATTING_SETTINGS;
    const shown = (minor: number): string =>
      formatMoneyDisplay(minor, currencyInfoFor(entry.currency), { settings });
    const row = taxedEntryRow(entry, {
      categoryName: null,
      categoryKind: null,
      refundBadge: null,
      names,
      settings,
      findCurrency: currencyInfoFor,
    });
    expect(row).toMatchObject({ preTax: shown(-15000), tax: shown(15000) });
  });
});
