/** A real database with one filed Q1 and one expense, and the writes of "Make it a tax payment" (#706). */
import {
  type AccountId,
  type BookId,
  type CategoryId,
  type CivilDate,
  type Entry,
  type EntryId,
  type MinorUnits,
  type TaxFilingId,
} from '@/domain';
import { renderHook } from '@testing-library/react';
import type { ReactNode } from 'react';
import { vi } from 'vitest';

import type { Statement } from '../client/db-client';
import { FiledQuestionProvider } from '../hooks/filed-question-port';
import {
  type MakeTaxPaymentInput,
  type MakeTaxPaymentResult,
  type UndoTaxPaymentResult,
  useMakeTaxPaymentWrite,
  useUndoMakeTaxPaymentWrite,
} from '../hooks/use-make-tax-payment';
import { getEntry } from '../repositories/entries-repository';
import type { MadeTaxPayment } from '../repositories/tax-convert-repository';
import { saveKeys } from '../save/save-keys';
import { accountStatement, testAccount } from '../testing/account-fixture';
import { openBinDatabase } from '../testing/bin-fixture';
import { budgetStatement, testBudget } from '../testing/budget-fixture';
import { bookSeed, categorySeed, testBook, testCategory } from '../testing/catalog-fixtures';
import { testEntry } from '../testing/entry-fixture';
import { createMemoryClient } from '../testing/memory-client';
import { wrapperFor } from '../testing/query-wrapper';
import { entrySeed } from '../testing/seeds';
import { taxFilingStatement, testTaxFiling } from '../testing/tax-filing-fixture';

export const FILING = 'q1' as TaxFilingId;

export const expense = (over: Partial<Entry> = {}): Entry =>
  testEntry({
    id: 'exp' as EntryId,
    accountId: 'biz' as AccountId,
    bookId: 'studio' as BookId,
    categoryId: 'food' as CategoryId,
    amount: 12000 as MinorUnits,
    occurredOn: '2026-04-28' as CivilDate,
    title: 'Tax office',
    ...over,
  });

export async function openConvert(row: Entry = expense(), more: readonly Statement[] = []) {
  const client = await createMemoryClient();
  const database = await openBinDatabase(() => Promise.resolve(client));
  await database.tracker.write('entry:setup', [
    accountStatement(testAccount({ id: 'biz' as AccountId, name: 'Biz', currency: row.currency })),
    ...categorySeed([testCategory({ id: 'food' as CategoryId, name: 'Food', kind: 'expense' })]),
    ...bookSeed([testBook({ id: 'studio' as BookId, name: 'Studio' })]),
    budgetStatement(testBudget()),
    taxFilingStatement(
      testTaxFiling(FILING, {
        periodStart: '2026-01-01' as CivilDate,
        periodEnd: '2026-03-31' as CivilDate,
      }),
    ),
    ...more,
    ...entrySeed([row]),
  ]);
  const ask = vi.fn(() => Promise.resolve(true));
  const onLate = vi.fn();
  const Base = wrapperFor(database);
  const wrapper = ({ children }: { children: ReactNode }) => (
    <Base>
      <FiledQuestionProvider value={ask}>{children}</FiledQuestionProvider>
    </Base>
  );
  const hook = renderHook(
    () => ({ make: useMakeTaxPaymentWrite(onLate), undo: useUndoMakeTaxPaymentWrite(onLate) }),
    { wrapper },
  );
  const works = client.transaction.bind(client);
  const query = (sql: string) => database.client.query(sql);
  const stored = async () => (await query(`SELECT * FROM entries WHERE id = '${row.id}'`))[0];
  return {
    client,
    database,
    ask,
    onLate,
    make: (input: MakeTaxPaymentInput): Promise<MakeTaxPaymentResult> =>
      hook.result.current.make.mutateAsync(input),
    undo: (made: MadeTaxPayment): Promise<UndoTaxPaymentResult> =>
      hook.result.current.undo.mutateAsync(made),
    stored,
    entry: () => getEntry(database.client, row.id),
    /** Written past the Save Tracker, so before what it kept. */
    run: (sql: string) => works([{ sql, params: [] }]),
    works,
    /** Every write is refused. */
    refuse: () => {
      client.transaction = () => Promise.reject(new Error('disk full'));
    },
    /** The next write is saved, but its answer is lost. */
    loseAnswer: () => {
      client.transaction = async (statements) => {
        client.transaction = works;
        await works(statements);
        throw new Error('answer lost');
      };
    },
    /** Storage works again, and what the Save Tracker kept is tried again. */
    mend: async () => {
      client.transaction = works;
      await database.tracker.write(saveKeys.preference('retry'), [
        { sql: 'DELETE FROM entries WHERE 0' },
      ]);
    },
  };
}

export type ConvertApp = Awaited<ReturnType<typeof openConvert>>;

export const withoutStamp = (row: Record<string, unknown> | undefined) => ({
  ...row,
  updated_at: 0,
});

/** The row a tax payment of `FILING` is stored as, next to the row before. */
export const converted = (before: Record<string, unknown> | undefined) => ({
  ...before,
  kind: 'tax-settlement',
  tax_filing_id: FILING,
  category_id: null,
  subcategory_id: null,
  manual_budget_id: null,
  excluded_budget_ids: '[]',
  schedule_kind: null,
  due_on: null,
  next_occurrence_created: 0,
});
