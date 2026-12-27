// @vitest-environment node
import {
  ALL_BOOKS_SCOPE,
  currencyInfoFor,
  type CsvExportRow,
  encodeEntriesCsv,
  encodeTaxReportCsv,
  type Period,
  taxReportCsvRows,
} from '@/domain';
import { afterEach, describe, expect, it } from 'vitest';

import type { DbClient } from '../client/db-client';
import { taxReportNarrowing } from '../hooks/tax-report-narrowing';
import { sqlContext } from '../hooks/use-filtered-entries';
import { listBooks } from '../repositories/books-repository';
import { listFilteredEntriesForExport } from '../repositories/csv-export-repository';
import type { ReportNarrowing } from '../repositories/report-narrowing-sql';
import { csvRecords, taxReport } from './financed-tax-setup';
import { Q1 } from './tax-gap-setup';
import { FINANCED, openQuarter, QUARTER } from './tax-one-period-setup';

let client: DbClient;
afterEach(async () => {
  await client.close();
});

const exported = async (narrowing?: ReportNarrowing): Promise<CsvExportRow[]> =>
  listFilteredEntriesForExport(
    client,
    QUARTER,
    await sqlContext(client, ALL_BOOKS_SCOPE, narrowing),
  );

/** One line per Entry, by id: its kind, amount, tax and amount before tax. */
const cells = (rows: readonly CsvExportRow[]) =>
  Object.fromEntries(
    csvRecords(encodeEntriesCsv(rows)).map((row) => [
      row.id ?? '',
      [row.kind, row.amount, row.tax_amount, row.pre_tax_amount],
    ]),
  );

const INVOICE = ['standard', '2300.00', '300.00', '2000.00'];
const SUPPLIES = ['standard', '-230.00', '30.00', '-200.00'];

describe('the CSV files of a quarter with all four (#706, #710)', () => {
  it('writes the figures of the Tax Report with the tax of the start', async () => {
    client = await openQuarter();
    const period: Period = { kind: 'custom', ...Q1 };
    const blocks = await taxReport(client, Q1.from, Q1.to);
    const file = encodeTaxReportCsv(blocks, period, currencyInfoFor);
    const [row, ...more] = csvRecords(file);
    expect(more).toEqual([]);
    // Taxed income, untaxed income, income, cost before tax, expenses, collected, paid, net.
    expect(Object.values(row ?? {}).filter((cell) => /^-?\d+\.\d\d$/.test(cell))).toEqual([
      '2000.00',
      '0.00',
      '2300.00',
      '50.00',
      '230.00',
      '300.00',
      '180.00',
      '120.00',
    ]);
  });

  it("holds what counts in the Tax Report's Entries file: no payment, no refund", async () => {
    client = await openQuarter();
    const narrowing = taxReportNarrowing('business', await listBooks(client), 'counted');
    // The start's cost is -150.00, written with the sign of money in; -200.00 + 150.00 = -50.00.
    expect(cells(taxReportCsvRows(await exported(narrowing)))).toEqual({
      invoice: INVOICE,
      supplies: SUPPLIES,
      [FINANCED]: ['loan-principal', '1150.00', '150.00', '150.00'],
    });
  });

  it('holds every row as it is stored in the Entries file', async () => {
    client = await openQuarter();
    expect(cells(await exported())).toEqual({
      invoice: INVOICE,
      supplies: SUPPLIES,
      [FINANCED]: ['loan-principal', '1150.00', '150.00', '1000.00'],
      payment: ['tax-settlement', '-100.00', '', ''],
      refund: ['tax-settlement', '25.00', '', ''],
    });
  });
});
