/**
 * One quarter with all four at once: ordinary taxed Entries, a financed start with tax (#710), a tax
 * payment and a refund (#706). CAD, in cents:
 *
 *   invoice   income   2,300.00, 300.00 tax in it
 *   supplies  expense    230.00,  30.00 tax in it
 *   start     Loan     1,150.00, 150.00 tax: counts as tax paid only
 *   payment   to the tax office, 100.00
 *   refund    from the tax office, 25.00
 */
import {
  ALL_BOOKS_SCOPE,
  currencyInfoFor,
  EMPTY_FILTER,
  type Entry,
  type EntryFilter,
  type EntryId,
  entryMatchesFilter,
  type LoanId,
  type MinorUnits,
  financedStarts,
  type TaxFilingId,
  type TotalsGroup,
} from '@/domain';

import type { DbClient } from '../client/db-client';
import { listBooks } from '../repositories/books-repository';
import { listCategories } from '../repositories/categories-repository';
import { getEntry } from '../repositories/entries-repository';
import { listLoans } from '../repositories/loans-repository';
import { taxFilingStatement, testTaxFiling } from '../testing/tax-filing-fixture';
import { financedLoan, forceTax, startStatements } from './financed-tax-setup';
import { business, openStudio, Q1, taxOffice } from './tax-gap-setup';

export const FILING = 'filing-q1' as TaxFilingId;
export const FINANCED = 'loan-gear-start' as EntryId;
const IDS = ['invoice', 'supplies', FINANCED, 'payment', 'refund'] as EntryId[];

export const QUARTER: EntryFilter = { ...EMPTY_FILTER, ...Q1 };

/** The filed quarter; `without` leaves some of the rows out. */
export async function openQuarter(without: readonly string[] = []): Promise<DbClient> {
  const rows: Entry[] = [
    business('invoice', '2026-02-10', 'income', 230000, 30000),
    business('supplies', '2026-02-20', 'expense', 23000, 3000),
    { ...taxOffice('2026-03-10', 'outflow', 10000), id: 'payment' as EntryId, taxFilingId: FILING },
    { ...taxOffice('2026-03-20', 'inflow', 2500), id: 'refund' as EntryId, taxFilingId: FILING },
  ];
  const start = without.includes(FINANCED)
    ? []
    : [...startStatements(financedLoan({ id: 'loan-gear' as LoanId })), forceTax(FINANCED, 15000)];
  return openStudio(
    rows.filter((row) => !without.includes(row.id)),
    [
      ...start,
      taxFilingStatement(testTaxFiling(FILING, { periodStart: Q1.from, periodEnd: Q1.to })),
    ],
  );
}

/** The totals groups the domain rules give for a filter of the Entries page: one group per Entry. */
export async function ruledGroups(client: DbClient, filter: EntryFilter): Promise<TotalsGroup[]> {
  const [books, categories, loans] = await Promise.all([
    listBooks(client),
    listCategories(client),
    listLoans(client, ALL_BOOKS_SCOPE),
  ]);
  const read = await Promise.all(IDS.map((id) => getEntry(client, id)));
  const entries = read.filter((entry): entry is Entry => entry !== null);
  const starts = financedStarts(
    loans.map(({ loan }) => loan),
    entries,
    books,
  );
  const kinds = new Map(categories.map((category) => [category.id, category]));
  const context = {
    accounts: new Map(),
    categories: kinds,
    scope: ALL_BOOKS_SCOPE,
    budgets: [],
    terms: [],
    bounds: new Map(),
    info: currencyInfoFor,
    partner: () => null,
    financedStarts: starts,
  };
  return entries
    .filter((entry) => entryMatchesFilter(entry, filter, context))
    .map((entry) => ({
      currency: entry.currency,
      kind: entry.kind,
      categoryKind: entry.categoryId === null ? null : (kinds.get(entry.categoryId)?.kind ?? null),
      direction: entry.direction,
      amount: starts.has(entry.id) ? (0 as MinorUnits) : entry.amount,
      tax: entry.taxAmount ?? (0 as MinorUnits),
      ...(starts.has(entry.id) ? { purchaseTax: true as const } : {}),
    }));
}
