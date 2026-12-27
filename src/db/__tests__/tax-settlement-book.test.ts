// @vitest-environment node
import {
  ALL_BOOKS_SCOPE,
  EMPTY_FILTER,
  HOME_BOOK_ID,
  planBulk,
  type TaxBookPick,
  taxPeriodTotals,
  utcMillis,
} from '@/domain';
import { afterEach, expect, it } from 'vitest';

import type { DbClient } from '../client/db-client';
import { taxReportNarrowing } from '../hooks/tax-report-narrowing';
import { sqlContext } from '../hooks/use-filtered-entries';
import { listBooks } from '../repositories/books-repository';
import { bulkFieldStatements } from '../repositories/bulk-statements';
import { listCategories } from '../repositories/categories-repository';
import { filteredBreakdownGroups } from '../repositories/filtered-totals';
import { business, openStudio, Q1, Q2, STUDIO } from './tax-gap-setup';

let client: DbClient;
afterEach(async () => {
  await client.close();
});

const PAYMENT = {
  ...business('tax-office', '2026-04-15', 'expense', 12000),
  kind: 'tax-settlement' as const,
  categoryId: null,
};

/** Every return figure of each Book pick and quarter. */
async function figures() {
  const [books, categories] = [await listBooks(client), await listCategories(client)];
  const picks: readonly TaxBookPick[] = ['business', 'home', STUDIO];
  return Promise.all(
    picks.flatMap((pick) =>
      [Q1, Q2].map(async (days) => {
        const narrowing = taxReportNarrowing(pick, books, 'counted');
        const ctx = await sqlContext(client, ALL_BOOKS_SCOPE, narrowing);
        const groups = await filteredBreakdownGroups(client, { ...EMPTY_FILTER, ...days }, ctx);
        return taxPeriodTotals(groups, pick, books, categories);
      }),
    ),
  );
}

it('keeps every tax figure when a bulk edit moves a tax payment to another Book (#706)', async () => {
  client = await openStudio([
    business('invoice', '2026-02-10', 'income', 115000, 15000),
    business('supplies', '2026-02-20', 'expense', 23000, 3000),
    PAYMENT,
  ]);
  const before = await figures();
  expect(before.flat()).not.toEqual([]);

  const { eligible } = planBulk('book', [PAYMENT], {
    accounts: [],
    categories: [],
    pickedKind: null,
  });
  const { statements } = bulkFieldStatements(eligible, { book_id: HOME_BOOK_ID }, utcMillis(5000));
  expect(statements).toHaveLength(1);
  await client.transaction(statements);

  expect(await figures()).toEqual(before);
});
