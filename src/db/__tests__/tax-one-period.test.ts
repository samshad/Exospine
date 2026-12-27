// @vitest-environment node
import {
  ALL_BOOKS_SCOPE,
  DEFAULT_MARKS,
  EMPTY_REPORT_FILTER,
  type EntryFilter,
  filteredTotals,
  preTaxTotals,
  reportTotals,
  taxLeft,
} from '@/domain';
import { afterEach, describe, expect, it } from 'vitest';

import type { DbClient } from '../client/db-client';
import { LEDGER_NARROWING } from '../hooks/ledger-narrowing';
import { sqlContext } from '../hooks/use-filtered-entries';
import { listBooks } from '../repositories/books-repository';
import { listFilteredKeys } from '../repositories/filtered-entries';
import { filteredTotalGroups } from '../repositories/filtered-totals';
import { type ReportNarrowing, reportNarrowing } from '../repositories/report-narrowing-sql';
import { listTaxPaid } from '../repositories/tax-settlement-repository';
import { blockOf } from './financed-tax-setup';
import { COSTS, Q1 } from './tax-gap-setup';
import { FILING, FINANCED, openQuarter, QUARTER, ruledGroups } from './tax-one-period-setup';

let client: DbClient;
afterEach(async () => {
  await client.close();
});

async function groups(filter: EntryFilter, narrowing?: ReportNarrowing) {
  return filteredTotalGroups(client, filter, await sqlContext(client, ALL_BOOKS_SCOPE, narrowing));
}

/** 100.00 paid to the tax office and 25.00 back, beside the totals and never in them. */
const OFFICE = { taxPayments: 10000, taxRefunds: 2500 };
/** In full the start counts nothing: 2,300.00 in, 230.00 out. */
const FULL = { income: 230000, expense: 23000, net: 207000 };
/** Less 300.00 tax in, and less 30.00 + 150.00 tax out: 230.00 - 180.00 = 50.00. */
const PRE_TAX = { income: 200000, expense: 5000, net: 195000 };
const NO_CORRECTIONS = { currency: 'CAD', correctionsIn: null, correctionsOut: null };

describe('a purchase, a financed start, a tax payment and a refund in one quarter (#706, #710)', () => {
  it('gives the Tax Report the tax of the start and nothing of the payment or refund', async () => {
    client = await openQuarter();
    const block = await blockOf(client, Q1.from, Q1.to);
    expect(block?.count).toBe(3);
    expect(block?.figures).toMatchObject({
      taxedIncome: 200000,
      totalIncome: 230000,
      totalExpenses: 23000,
      expensesPreTax: 5000,
      taxCollected: 30000,
      taxPaid: 18000,
      netTax: 12000,
    });
  });

  it('gives the Custom Report the same figures and no tax payments', async () => {
    client = await openQuarter();
    const books = await listBooks(client);
    const read = await groups(QUARTER, reportNarrowing(EMPTY_REPORT_FILTER, books, DEFAULT_MARKS));
    expect(reportTotals(read)).toMatchObject([
      { income: 230000, expense: 23000, taxCollected: 30000, taxPaid: 18000 },
    ]);
    expect(filteredTotals(read)).toEqual([{ ...NO_CORRECTIONS, ...FULL }]);
    expect(preTaxTotals(read)).toEqual([{ ...NO_CORRECTIONS, ...PRE_TAX }]);
  });

  it('lists all five in the ledger, with the payment and refund on their own line', async () => {
    client = await openQuarter();
    const ctx = await sqlContext(client, ALL_BOOKS_SCOPE, LEDGER_NARROWING);
    const keys = await listFilteredKeys(client, QUARTER, ctx);
    expect(keys.map((key) => key.id).sort()).toEqual(
      ['invoice', FINANCED, 'payment', 'refund', 'supplies'].sort(),
    );
    const read = await groups(QUARTER, LEDGER_NARROWING);
    expect(filteredTotals(read)).toEqual([{ ...NO_CORRECTIONS, ...FULL, ...OFFICE }]);
    expect(preTaxTotals(read)).toEqual([{ ...NO_CORRECTIONS, ...PRE_TAX, ...OFFICE }]);
  });

  it('finds the start by its Loan Category in the ledger, and no payment or refund', async () => {
    client = await openQuarter();
    const read = await groups({ ...QUARTER, categoryIds: [COSTS] }, LEDGER_NARROWING);
    // 230.00 in full; before tax 230.00 - 30.00 - 150.00 = 50.00.
    expect(filteredTotals(read)).toEqual([
      { ...NO_CORRECTIONS, income: 0, expense: 23000, net: -23000 },
    ]);
    expect(preTaxTotals(read)).toEqual([
      { ...NO_CORRECTIONS, income: 0, expense: 5000, net: -5000 },
    ]);
  });
});

describe('the filter totals of the Entries page over all four (#706, #710)', () => {
  const NOTHING = { income: 0, expense: 0, net: 0, taxOnly: true };
  it.each([
    ['no filter', QUARTER, { ...FULL, ...OFFICE }, { ...PRE_TAX, ...OFFICE }],
    [
      // The start keeps no Category of its own, so only the supplies are found: 230.00 - 30.00.
      'a Category',
      { ...QUARTER, categoryIds: [COSTS] },
      { income: 0, expense: 23000, net: -23000 },
      { income: 0, expense: 20000, net: -20000 },
    ],
    [
      'the chip "Tax payments"',
      { ...QUARTER, types: ['tax-settlement'] },
      { ...NOTHING, ...OFFICE },
      { ...NOTHING, ...OFFICE },
    ],
  ] satisfies [string, EntryFilter, object, object][])(
    'are the same from SQL and from the domain with %s',
    async (_name, filter, full, preTax) => {
      client = await openQuarter();
      for (const read of [await groups(filter), await ruledGroups(client, filter)]) {
        expect(filteredTotals(read)).toEqual([{ ...NO_CORRECTIONS, ...full }]);
        expect(preTaxTotals(read)).toEqual([{ ...NO_CORRECTIONS, ...preTax }]);
      }
    },
  );
});

describe('"Paid" and what is left to pay for the filed quarter (#706, #710)', () => {
  it.each([
    // 300.00 - 30.00 - 150.00 = 120.00 owed; 100.00 - 25.00 = 75.00 paid; 45.00 left.
    ['all four', [], 12000, 7500, 4500],
    // Without the start the return is 150.00 higher, and "Paid" the same.
    ['no financed start', [FINANCED], 27000, 7500, 19500],
    // The payment and refund never change the return.
    ['no payment or refund', ['payment', 'refund'], 12000, 0, 12000],
  ])('with %s', async (_name, without, net, paid, left) => {
    client = await openQuarter(without);
    const netTax = (await blockOf(client, Q1.from, Q1.to))?.figures.netTax ?? 0;
    const stored = (await listTaxPaid(client)).get(FILING)?.[0]?.paid ?? 0;
    expect([netTax, stored, taxLeft(netTax, stored)]).toEqual([net, paid, left]);
  });
});
