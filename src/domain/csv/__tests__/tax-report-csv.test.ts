import { describe, expect, it } from 'vitest';

import {
  type CurrencyCode,
  currencyInfoFor,
  encodeTaxReportCsv,
  MAX_MINOR_UNITS,
  periodOf,
  quarterOf,
  TAX_REPORT_CSV_HEADERS,
  taxPeriodTotals,
  type TaxBookPick,
  type TaxTotalsGroup,
} from '../..';
import { EUR } from '../../__tests__/standard-entry-fixtures';
import {
  BOOKS,
  CATEGORIES,
  date,
  g,
  home,
  income,
  old,
  shop,
} from '../../tax/__tests__/tax-period-fixtures';

const quarter = quarterOf(date('2026-08-09'));

/** The file's data lines for these read groups, as the report would fold them. */
function rows(
  groups: readonly TaxTotalsGroup[],
  pick: TaxBookPick = 'all',
  books = BOOKS,
): string[] {
  const blocks = taxPeriodTotals(groups, pick, books, CATEGORIES);
  return encodeTaxReportCsv(blocks, quarter, currencyInfoFor).split('\r\n').slice(1, -1);
}

const business = [
  g({ ...income, amount: 11_300, tax: 1_300 }),
  g({ ...income, amount: 2_000 }),
  g({ amount: 5_650, tax: 650 }),
  g({ amount: 1_000 }),
];
const atHome = { bookId: home.id };
const homeGroups = [
  g({ ...atHome, ...income, amount: 1_130, tax: 130 }),
  g({ ...atHome, amount: 2_260, tax: 260 }),
];

describe('encodeTaxReportCsv', () => {
  it('writes BOM, CRLF and the thirteen columns, Business figures beside Home tax', () => {
    const blocks = taxPeriodTotals([...business, ...homeGroups], 'all', BOOKS, CATEGORIES);
    const lines = encodeTaxReportCsv(blocks, quarter, currencyInfoFor).split('\r\n');
    const header =
      'period_from,period_to,currency,taxed_income,non_taxed_income,total_income,expenses_pre_tax,total_expenses,tax_collected,tax_paid,net_tax,home_tax_collected,home_tax_paid';
    expect(lines).toEqual([
      `\uFEFF${header}`,
      '2026-07-01,2026-09-30,USD,100.00,20.00,133.00,60.00,66.50,13.00,6.50,6.50,1.30,2.60',
      '',
    ]);
    expect(TAX_REPORT_CSV_HEADERS).toEqual(header.split(','));
  });

  it('gives one row per currency, never a sum', () => {
    expect(rows([g({ amount: 5_650, tax: 650 }), g({ currency: EUR, amount: 100 })])).toEqual([
      '2026-07-01,2026-09-30,EUR,0.00,0.00,0.00,1.00,1.00,0.00,0.00,0.00,0.00,0.00',
      '2026-07-01,2026-09-30,USD,0.00,0.00,0.00,50.00,56.50,0.00,6.50,-6.50,0.00,0.00',
    ]);
  });

  it("writes each row with its own currency's decimals", () => {
    const whole = g({ currency: 'JPY' as CurrencyCode, amount: 5_650, tax: 650 });
    expect(rows([g({ amount: 100 }), whole])).toContain(
      '2026-07-01,2026-09-30,JPY,0,0,0,5000,5650,0,650,-650,0,0',
    );
  });

  it('leaves the Home cells empty when Home is not in view', () => {
    const line = '2026-07-01,2026-09-30,USD,100.00,20.00,133.00,60.00,66.50,13.00,6.50,6.50,,';
    for (const pick of ['business', shop.id] as const) {
      expect(rows([...business, ...homeGroups], pick)).toEqual([line]);
    }
  });

  it("holds Home's income and expenses, and its tax only in the Home columns, with Home picked", () => {
    expect(rows([...business, ...homeGroups], 'home')).toEqual([
      '2026-07-01,2026-09-30,USD,10.00,0.00,11.30,20.00,22.60,,,,1.30,2.60',
    ]);
  });

  describe('keeps All apart from Home picked', () => {
    const zeroBusiness =
      '2026-07-01,2026-09-30,USD,0.00,0.00,0.00,0.00,0.00,0.00,0.00,0.00,1.30,2.60';

    it('when a currency holds Home Entries only', () => {
      expect(rows(homeGroups)).toEqual([zeroBusiness]);
      expect(rows([g({ ...atHome, currency: EUR, amount: 100 }), ...business])[0]).toBe(
        '2026-07-01,2026-09-30,EUR,0.00,0.00,0.00,0.00,0.00,0.00,0.00,0.00,0.00,0.00',
      );
    });

    it('when the only business Book with Entries is archived', () => {
      expect(rows([...homeGroups, g({ bookId: old.id, amount: 100 })])).toEqual([
        '2026-07-01,2026-09-30,USD,0.00,0.00,0.00,1.00,1.00,0.00,0.00,0.00,1.30,2.60',
      ]);
    });

    it('while Home picked with no business Book writes the Home file', () => {
      expect(rows(homeGroups, 'home', [home])).toEqual([
        '2026-07-01,2026-09-30,USD,10.00,0.00,11.30,20.00,22.60,,,,1.30,2.60',
      ]);
    });
  });

  it('does not read an empty Book list as Home picked', () => {
    const blocks = taxPeriodTotals(business, 'all', BOOKS, CATEGORIES);
    const csv = encodeTaxReportCsv(
      blocks.map((block) => ({ ...block, books: [] })),
      quarter,
      currencyInfoFor,
    );
    expect(csv.split('\r\n')[1]?.split(',').slice(8, 11)).toEqual(['13.00', '6.50', '6.50']);
  });

  it('adds no tax for a restored Loan Payment with stored tax', () => {
    const paid = { kind: 'loan-payment' as const, taxLabel: 'VAT' };
    expect(
      rows([
        g({ ...paid, amount: 5_650, tax: 650 }),
        g({ ...paid, ...income, amount: 2_260, tax: 260 }),
        g({ ...paid, ...atHome, amount: 1_130, tax: 130 }),
      ]),
    ).toEqual(['2026-07-01,2026-09-30,USD,0.00,22.60,22.60,56.50,56.50,0.00,0.00,0.00,0.00,0.00']);
  });

  it('writes too-large in every column a figure beyond the limit reaches', () => {
    const huge = g({ ...income, amount: MAX_MINOR_UNITS, tax: MAX_MINOR_UNITS });
    const spent = g({ amount: MAX_MINOR_UNITS, tax: MAX_MINOR_UNITS });
    const t = 'too-large';
    expect(rows([huge, huge, spent, spent, spent, spent])[0]?.split(',').slice(3)).toEqual([
      ...[t, '0.00', t, t, t, t, t, t],
      ...['0.00', '0.00'],
    ]);
    const homeTooLarge = { ...atHome, amount: 100, tax: MAX_MINOR_UNITS };
    expect(
      rows([g(homeTooLarge), g(homeTooLarge)])[0]
        ?.split(',')
        .slice(-2),
    ).toEqual(['0.00', t]);
  });

  it('writes only the header for no block, and empty dates for an unbounded period', () => {
    expect(rows([])).toEqual([]);
    const blocks = taxPeriodTotals([g({ amount: 100 })], 'business', BOOKS, CATEGORIES);
    const csv = encodeTaxReportCsv(
      blocks,
      periodOf('all-time', date('2026-08-09')),
      currencyInfoFor,
    );
    expect(csv.split('\r\n')[1]?.startsWith(',,USD,')).toBe(true);
  });
});
