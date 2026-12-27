// @vitest-environment node
import {
  DEFAULT_ACCOUNT_ID,
  type Entry,
  type EntryId,
  type MinorUnits,
  parseTaxRate,
  type TaxFilingId,
  utcMillis,
} from '@/domain';
import { buildImportPlan, CSV_V1_HEADERS, encodeEntriesCsv, parseCsvText } from '@/domain/csv';
import { afterEach, describe, expect, it } from 'vitest';

import type { DbClient } from '../client/db-client';
import { listAccounts } from '../repositories/accounts-repository';
import { listBooks } from '../repositories/books-repository';
import { listCategories } from '../repositories/categories-repository';
import { buildCsvImportStatements } from '../repositories/csv-import-repository';
import { getEntry } from '../repositories/entries-repository';
import {
  business,
  cashBalance,
  COSTS,
  openStudio,
  Q1,
  Q2,
  returnFigures,
  taxOffice,
} from './tax-gap-setup';

let client: DbClient;
afterEach(async () => {
  await client.close();
});

const FILING = 'filing-q1' as TaxFilingId;
const PAYMENT = {
  ...taxOffice('2026-04-15', 'outflow', 12000),
  id: 'paid' as EntryId,
  taxFilingId: FILING,
};
const REFUND = {
  ...taxOffice('2026-05-15', 'inflow', 2000),
  id: 'back' as EntryId,
  taxFilingId: FILING,
};
const FILE = [
  business('invoice', '2026-02-10', 'income', 115000, 15000),
  business('supplies', '2026-02-20', 'expense', 23000, 3000),
  PAYMENT,
  REFUND,
];

/** Exports `rows` from a ledger holding `FILE` and imports the file into one without them. */
async function roundTrip(rows: readonly Entry[]) {
  client = await openStudio(FILE);
  const balance = await cashBalance(client);
  const taxes = await quarters(client);
  const [accounts, books, categories] = await Promise.all([
    listAccounts(client),
    listBooks(client),
    listCategories(client),
  ]);
  const csv = encodeEntriesCsv(
    rows.map((entry) => ({
      entry,
      account: accounts.find((a) => a.id === DEFAULT_ACCOUNT_ID) ?? null,
      category: categories.find((c) => c.id === entry.categoryId) ?? null,
      subcategory: null,
      book: books.find((b) => b.id === entry.bookId) ?? null,
    })),
  );
  await client.close();

  const table = parseCsvText(csv);
  if (!table.ok) throw new Error('unreadable');
  expect(table.value.headers).toEqual([...CSV_V1_HEADERS]);

  client = await openStudio([]);
  let seq = 0;
  const plan = buildImportPlan({
    table: table.value,
    format: 'v1',
    existingBooks: await listBooks(client),
    existingAccounts: await listAccounts(client),
    existingCategories: await listCategories(client),
    existingEntryIds: new Set(),
    existingBudgets: [],
    existingGoals: [],
    mainCurrency: PAYMENT.currency,
    now: utcMillis(9000),
    generateId: () => `gen-${String(++seq)}`,
  });
  expect(plan.skippedRows).toEqual([]);
  await client.transaction(buildCsvImportStatements(plan, utcMillis(9000)));

  return { balance, taxes, plan };
}

/** The tax figures of both quarters. */
const quarters = async (ledger: DbClient) => [
  await returnFigures(ledger, Q1),
  await returnFigures(ledger, Q2),
];

describe('a tax payment and a refund, exported as CSV and imported again (#706)', () => {
  it('gives the same balance, names no filed period and adds no column', async () => {
    const { balance, plan } = await roundTrip(FILE);
    expect(plan.skippedRows).toEqual([]);

    expect(await cashBalance(client)).toBe(balance);
    expect(await getEntry(client, PAYMENT.id)).toMatchObject({
      kind: 'tax-settlement',
      direction: 'outflow',
      amount: 12000,
      taxFilingId: null,
    });
    expect(await getEntry(client, REFUND.id)).toMatchObject({
      kind: 'tax-settlement',
      direction: 'inflow',
      amount: 2000,
      taxFilingId: null,
    });
  });

  it('keeps the whole amount and changes no tax figure when the file gives it tax and links', async () => {
    const rate = parseTaxRate('15');
    if (!rate.ok) throw new Error('bad rate');
    const changed = {
      ...PAYMENT,
      categoryId: COSTS,
      taxLabel: 'HST',
      taxRate: rate.value,
      taxAmount: 1565 as MinorUnits,
      goalId: 'g-1',
      manualBudgetId: 'b-1',
    };

    const { balance, taxes, plan } = await roundTrip([
      ...FILE.filter((e) => e !== PAYMENT),
      changed,
    ]);

    expect(plan.skippedRows).toEqual([]);
    expect(plan.notes).toContain('Dropped unsupported links: goal_id, budget_id');
    expect(await cashBalance(client)).toBe(balance);
    expect(await quarters(client)).toEqual(taxes);
    expect(await getEntry(client, PAYMENT.id)).toMatchObject({
      amount: 12000,
      categoryId: null,
      taxLabel: null,
      taxRate: null,
      taxAmount: null,
      goalId: null,
      manualBudgetId: null,
    });
  });
});
