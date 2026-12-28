// @vitest-environment node
import {
  ALL_BOOKS_SCOPE,
  type CivilDate,
  createCurrencyRegistry,
  type CsvExportRow,
  type CurrencyCode,
  parseCsvRow,
  parseCsvText,
  DEFAULT_ACCOUNT_ID,
  EMPTY_FILTER,
  type LoanId,
  type MinorUnits,
  encodeEntriesCsv,
  taxReportCsvRows,
} from '@/domain';
import { afterEach, describe, expect, it } from 'vitest';

import type { DbClient } from '../client/db-client';
import { taxReportNarrowing } from '../hooks/tax-report-narrowing';
import { sqlContext } from '../hooks/use-filtered-entries';
import { listBooks } from '../repositories/books-repository';
import { listFilteredEntriesForExport } from '../repositories/csv-export-repository';
import { loanRow } from '../testing/loan-fixture';
import { entrySeed } from '../testing/seeds';
import { blockOf, csvRecords, financedLoan, forceTax, startStatements } from './financed-tax-setup';
import { made } from './overview-fixture';
import { COSTS, openStudio, STUDIO } from './tax-gap-setup';

let client: DbClient;
afterEach(async () => {
  await client.close();
});

const registry = createCurrencyRegistry();
if (!registry.ok) throw new Error('registry');

async function open(currency: CurrencyCode, payments: number): Promise<void> {
  const loan = financedLoan({ currency });
  const rows = Array.from({ length: payments }, (_, index) =>
    loanRow(`pay-${String(index)}`, loan.id, 'loan-payment', 11500, {
      currency,
      accountId: DEFAULT_ACCOUNT_ID,
      bookId: STUDIO,
      categoryId: COSTS,
      direction: 'outflow',
      occurredOn: `2026-02-${String(index + 1).padStart(2, '0')}` as CivilDate,
    }),
  );
  client = await openStudio([]);
  await client.transaction([
    ...startStatements(loan),
    forceTax('loan-gear-start', 15000),
    ...entrySeed(rows),
  ]);
}

async function exported(from: string, to: string): Promise<CsvExportRow[]> {
  const books = await listBooks(client);
  const narrowing = taxReportNarrowing('business', books, 'counted');
  const ctx = await sqlContext(client, ALL_BOOKS_SCOPE, narrowing);
  const filter = { ...EMPTY_FILTER, from: from as CivilDate, to: to as CivilDate };
  return listFilteredEntriesForExport(client, filter, ctx);
}

function records(rows: readonly CsvExportRow[]): Record<string, string>[] {
  return registry.ok ? csvRecords(encodeEntriesCsv(rows, registry.value)) : [];
}

describe("the Tax Report's Entries file and a financed start (#710)", () => {
  it.each([
    ['JPY', 0],
    ['KWD', 3],
  ] as const)('adds up to the report in %s', async (code, decimals) => {
    const unit = 10 ** decimals;
    for (const payments of [10, 4, 0]) {
      await open(code as CurrencyCode, payments);
      const file = records(taxReportCsvRows(await exported('2026-01-01', '2026-12-31')));
      // `pre_tax_amount` where filled, else `amount`; money out is written below zero.
      const sum = file.reduce(
        (total, row) =>
          total +
          Math.round(Number(row.pre_tax_amount === '' ? row.amount : row.pre_tax_amount) * unit),
        0,
      );
      const block = await blockOf(client, '2026-01-01', '2026-12-31', code);
      expect(0 - sum).toBe(block?.figures.expensesPreTax);
      expect(0 - sum).toBe(payments * 11500 - 15000);
      if (payments > 0) await client.close();
    }
  });

  it('holds no other Principal row, not even one with tax written by hand', async () => {
    await open('CAD' as CurrencyCode, 1);
    const more = loanRow('more', 'loan-gear' as LoanId, 'loan-principal', 23000, {
      accountId: null,
      bookId: STUDIO,
      categoryId: COSTS,
      direction: 'inflow',
      occurredOn: '2026-03-01' as CivilDate,
    });
    await client.transaction([...entrySeed([more]), forceTax('more', 3000)]);
    const rows = await exported('2026-01-01', '2026-12-31');
    expect(rows.map((row) => row.entry.id)).toEqual(
      expect.arrayContaining(['loan-gear-start', 'pay-0']),
    );
    expect(rows).toHaveLength(2);
  });

  it('gets the same answer from the import as the plain file: Loan rows are refused', async () => {
    await open('CAD' as CurrencyCode, 2);
    const rows = await exported('2026-01-01', '2026-12-31');
    const readBack = (from: readonly CsvExportRow[]) => {
      const parsed = parseCsvText(encodeEntriesCsv(from, registry.value));
      if (!parsed.ok) throw new Error('not read');
      const { headers, rows: lines } = parsed.value;
      return lines.map((line) => parseCsvRow(line, { headers, format: 'v1' }));
    };
    const read = readBack(taxReportCsvRows(rows));
    expect(read).toHaveLength(3);
    expect(read.map((row) => (row.ok ? 'read' : row.error))).toEqual(
      [2, 3, 4].map((n) => `Row ${String(n)}: Loan entries are not supported yet`),
    );
    expect(read).toEqual(readBack(rows));
  });

  it('imports a file of 43 columns as one of 42, a payment with interest skipped', async () => {
    await open('CAD' as CurrencyCode, 1);
    await client.transaction(
      entrySeed([
        loanRow('interest', 'loan-gear' as LoanId, 'loan-payment', 88000, {
          currency: 'CAD' as CurrencyCode,
          accountId: DEFAULT_ACCOUNT_ID,
          bookId: STUDIO,
          categoryId: COSTS,
          loanInterestAmount: 4667 as MinorUnits,
          direction: 'outflow',
          occurredOn: '2026-03-01' as CivilDate,
        }),
        made('shop', '2026-03-02', { bookId: STUDIO, categoryId: COSTS }),
      ]),
    );
    const rows = await exported('2026-01-01', '2026-12-31');
    const parsed = parseCsvText(encodeEntriesCsv(rows, registry.value));
    if (!parsed.ok) throw new Error('not read');
    const { headers, rows: lines } = parsed.value;
    expect(headers).toHaveLength(43);
    expect(lines.map((line) => line.cells[42])).toContain('46.67');

    const read = lines.map((line) => parseCsvRow(line, { headers, format: 'v1' }));
    const narrow = lines.map((line) =>
      parseCsvRow(
        { ...line, cells: line.cells.slice(0, 42) },
        { headers: headers.slice(0, 42), format: 'v1' },
      ),
    );
    expect(read).toEqual(narrow);
    // Oldest first: the start, a payment, the one with interest, then the ordinary Entry.
    expect(read.map((row) => (row.ok ? 'read' : row.error))).toEqual([
      'Row 2: Loan entries are not supported yet',
      'Row 3: Loan entries are not supported yet',
      'Row 4: Loan entries are not supported yet',
      'read',
    ]);
  });

  it('changes that one cell and no other, and the Entries file not at all', async () => {
    await open('CAD' as CurrencyCode, 2);
    const rows = await exported('2026-01-01', '2026-12-31');
    const plain = records(rows);
    const shaped = records(taxReportCsvRows(rows));
    expect(plain.map((r) => r.pre_tax_amount)).toEqual(['1000.00', '', '']);
    expect(shaped.map((r) => r.pre_tax_amount)).toEqual(['150.00', '', '']);
    expect(shaped.map((r) => ({ ...r, pre_tax_amount: '' }))).toEqual(
      plain.map((r) => ({ ...r, pre_tax_amount: '' })),
    );
  });
});
