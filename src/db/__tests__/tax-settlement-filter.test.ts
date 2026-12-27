// @vitest-environment node
import {
  ALL_BOOKS_SCOPE,
  currencyLookup,
  EMPTY_FILTER,
  type Entry,
  type EntryFilter,
  type EntryFilterContext,
  type EntryFilterType,
  entryMatchesFilter,
  registryWithFallback,
  filteredTotals,
  HOME_BOOK_ID,
  planBulk,
  summaryRows,
  type TaxFilingId,
  utcMillis,
} from '@/domain';
import { afterEach, describe, expect, it } from 'vitest';

import type { DbClient } from '../client/db-client';
import { sqlContext } from '../hooks/use-filtered-entries';
import { bulkFieldStatements } from '../repositories/bulk-statements';
import { listFilteredKeys } from '../repositories/filtered-entries';
import { filteredTotalGroups } from '../repositories/filtered-totals';
import { listTaxPaid } from '../repositories/tax-settlement-repository';
import { business, openStudio, STUDIO, taxOffice } from './tax-gap-setup';

let client: DbClient;
afterEach(async () => {
  await client.close();
});

const FILING = 'filing-q1' as TaxFilingId;
const PAYMENT: Entry = {
  ...taxOffice('2026-04-15', 'outflow', 12000),
  id: 'payment' as Entry['id'],
  taxFilingId: FILING,
};
const REFUND: Entry = {
  ...taxOffice('2026-05-15', 'inflow', 8000),
  id: 'refund' as Entry['id'],
};
const ROWS = [business('invoice', '2026-02-10', 'income', 115000, 15000), PAYMENT, REFUND];

const filterOf = (types: readonly EntryFilterType[]): EntryFilter => ({ ...EMPTY_FILTER, types });

/** The ids the database reads for the filter. */
async function read(filter: EntryFilter): Promise<string[]> {
  const ctx = await sqlContext(client, ALL_BOOKS_SCOPE);
  return (await listFilteredKeys(client, filter, ctx)).map((match) => match.id).sort();
}

/** The same rows by the domain rule. */
function ruled(filter: EntryFilter): string[] {
  const ctx: EntryFilterContext = {
    accounts: new Map(),
    categories: new Map(),
    scope: ALL_BOOKS_SCOPE,
    budgets: [],
    terms: [],
    bounds: new Map(),
    info: currencyLookup(registryWithFallback([])),
    partner: () => null,
  };
  return ROWS.filter((entry) => entryMatchesFilter(entry, filter, ctx))
    .map((entry) => entry.id as string)
    .sort();
}

/** The summary lines of one Book's Entries. */
async function linesOfBook(bookId: Entry['bookId']) {
  const ctx = await sqlContext(client, { kind: 'one', bookId: bookId });
  return summaryRows(filteredTotals(await filteredTotalGroups(client, EMPTY_FILTER, ctx)));
}

describe('the filter type "Tax payments" (#706)', () => {
  it('reads payments and refunds, the same rows as the domain rule', async () => {
    client = await openStudio(ROWS);
    const filter = filterOf(['tax-settlement']);
    expect(ruled(filter)).toEqual(['payment', 'refund']);
    expect(await read(filter)).toEqual(ruled(filter));
  });

  it.each(['normal', 'transfer', 'balance-correction', 'loan'] as const)(
    'leaves both out of the type %s',
    async (type) => {
      client = await openStudio(ROWS);
      const expected = type === 'normal' ? ['invoice'] : [];
      expect(ruled(filterOf([type]))).toEqual(expected);
      expect(await read(filterOf([type]))).toEqual(expected);
    },
  );

  it('moves the line with a bulk change of Book, while "Paid" stays the same', async () => {
    client = await openStudio([PAYMENT]);
    const paid = await listTaxPaid(client);
    expect((await linesOfBook(STUDIO)).flatMap((row) => row.tax ?? [])).toHaveLength(1);
    expect(await linesOfBook(HOME_BOOK_ID)).toEqual([]);

    const { eligible } = planBulk('book', [PAYMENT], {
      accounts: [],
      categories: [],
      pickedKind: null,
    });
    const { statements } = bulkFieldStatements(
      eligible,
      { book_id: HOME_BOOK_ID },
      utcMillis(5000),
    );
    await client.transaction(statements);

    expect(await linesOfBook(STUDIO)).toEqual([]);
    expect((await linesOfBook(HOME_BOOK_ID))[0]?.tax?.[0]?.value).toBe(12000);
    expect(paid.get(FILING)?.[0]?.paid).toBe(12000);
    expect(await listTaxPaid(client)).toEqual(paid);
  });
});
