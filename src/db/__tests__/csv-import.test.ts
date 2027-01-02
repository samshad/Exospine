// @vitest-environment node
import {
  buildImportPlan,
  parseCsvText,
  type Account,
  type AccountId,
  type Book,
  type BookId,
  type Category,
  type CategoryId,
  type CivilDate,
  type CurrencyCode,
  type EntryId,
  type ImportPlan,
  type MinorUnits,
  type UtcMillis,
} from '@/domain';
import { afterEach, describe, expect, it } from 'vitest';

import type { DbClient } from '../client/db-client';
import { listAccounts } from '../repositories/accounts-repository';
import { listBudgets } from '../repositories/budgets-repository';
import { listBooks } from '../repositories/books-repository';
import { listCategories } from '../repositories/categories-repository';
import {
  buildCsvImportStatements,
  listExistingEntryIds,
} from '../repositories/csv-import-repository';
import { getEntry } from '../repositories/entries-repository';
import { saveKeys } from '../save/save-keys';
import { createSaveTracker } from '../save/save-tracker';
import { migrate } from '../schema/migrate';
import { createMemoryClient } from '../testing/memory-client';
import { createMemoryStorage } from '../testing/memory-storage';
import { entrySeed } from '../testing/seeds';
import { budgetStatement, testBudget } from '../testing/budget-fixture';
import { testEntry } from '../testing/entry-fixture';

let client: DbClient | undefined;
afterEach(async () => {
  if (client !== undefined) {
    await client.close();
    client = undefined;
  }
});

const CAD = 'CAD' as CurrencyCode;
const eid = (s: string) => s as EntryId;
const aid = (s: string) => s as AccountId;
const cid = (s: string) => s as CategoryId;
const bid = (s: string) => s as BookId;
const day = (s: string) => s as CivilDate;
const minor = (n: number) => n as MinorUnits;
const ms = (n: number) => n as UtcMillis;

function samplePlan(overrides: Partial<ImportPlan> = {}): ImportPlan {
  const book: Book = {
    id: bid('b-studio'),
    name: 'Studio',
    kind: 'business',
    colour: null,
    icon: null,
    sortOrder: 1,
    isDefault: false,
    isArchived: false,
  };
  const account: Account = {
    id: aid('a-cheq'),
    name: 'Chequing',
    type: 'checking',
    last4: '1234',
    currency: CAD,
    defaultBookId: bid('b-studio'),
    colour: null,
    sortOrder: 0,
    isDefault: false,
    isClosed: false,
  };
  const parentCat: Category = {
    id: cid('c-food'),
    name: 'Food',
    kind: 'expense',
    parentId: null,
    colour: null,
    icon: null,
    emoji: null,
    sortOrder: 0,
    isArchived: false,
  };
  const subCat: Category = {
    id: cid('c-coffee'),
    name: 'Coffee',
    kind: 'expense',
    parentId: cid('c-food'),
    colour: null,
    icon: null,
    emoji: null,
    sortOrder: 0,
    isArchived: false,
  };
  const entry1 = testEntry({
    id: eid('e-1'),
    accountId: aid('a-cheq'),
    categoryId: cid('c-food'),
    subcategoryId: cid('c-coffee'),
    bookId: bid('b-studio'),
    amount: minor(450),
    currency: CAD,
    occurredOn: day('2026-03-01'),
    createdAt: ms(100),
    updatedAt: ms(100),
  });
  const entry2 = testEntry({
    id: eid('e-2'),
    accountId: aid('a-cheq'),
    categoryId: cid('c-food'),
    bookId: bid('b-studio'),
    amount: minor(900),
    currency: CAD,
    occurredOn: day('2026-03-02'),
    createdAt: ms(100),
    updatedAt: ms(100),
  });
  return {
    format: 'v1',
    booksToCreate: [book],
    accountsToCreate: [account],
    categoriesToCreate: [subCat, parentCat], // intentionally out of order to test parent-first sorting
    entriesToSave: [entry1, entry2],
    attachmentsToSave: [],
    accountMappings: [],
    newCategories: [subCat, parentCat],
    newBooks: [book],
    notes: [],
    skippedRows: [],
    possibleDuplicates: [],
    counts: {
      entriesToSave: 2,
      alreadyPresent: 0,
      intoClosedAccounts: 0,
      archivedCategories: 0,
      archivedBooks: 0,
      oneSidedTransfers: 0,
      rowsSkipped: 0,
      duplicatesSkipped: 0,
    },
    overrides: {},
    _base: {} as ImportPlan['_base'],
    ...overrides,
  };
}

describe('csv-import-repository & saveKeys.csvImport', () => {
  it('exposes csvImport save key', () => {
    expect(saveKeys.csvImport).toBe('csv:import');
  });

  it('orders statements Books -> Accounts -> parent Categories -> Subcategories -> Entries and skips existing IDs', async () => {
    client = await createMemoryClient();
    await migrate(client);
    await client.transaction(
      entrySeed([
        testEntry({
          id: eid('e-1'),
          accountId: aid('cash'),
          currency: CAD,
          amount: minor(100),
        }),
      ]),
    );

    const existing = await listExistingEntryIds(client);
    expect(existing.has('e-1')).toBe(true);

    const stmts = buildCsvImportStatements(samplePlan(), ms(500), existing);
    expect(stmts).toHaveLength(5);
    expect(stmts[0]?.sql).toContain('INSERT INTO books');
    expect(stmts[1]?.sql).toContain('INSERT INTO accounts');
    expect(stmts[2]?.sql).toContain('INSERT INTO categories');
    expect(stmts[2]?.params?.[0]).toBe('c-food'); // parent first
    expect(stmts[3]?.sql).toContain('INSERT INTO categories');
    expect(stmts[3]?.params?.[0]).toBe('c-coffee'); // subcategory second
    expect(stmts[4]?.sql).toContain('INSERT INTO entries');
    expect(stmts[4]?.params?.[0]).toBe('e-2'); // e-1 skipped
  });

  it('commits atomically via SaveTracker and rolls back all changes on mid-batch failure', async () => {
    client = await createMemoryClient();
    await migrate(client);
    await client.transaction(
      entrySeed([
        testEntry({
          id: eid('e-2'),
          accountId: aid('cash'),
          currency: CAD,
          amount: minor(100),
        }),
      ]),
    );

    const tracker = createSaveTracker({ client, storage: createMemoryStorage() });
    // Pass empty existingIds so e-2 collides mid-batch with existing PK
    const failingStmts = buildCsvImportStatements(samplePlan(), ms(500), new Set());
    const result = await tracker.write(saveKeys.csvImport, failingStmts);
    expect(result.saved).toBe(false);

    // Rollback verified: no Book, Account, Category, or e-1 was persisted
    const books = await listBooks(client);
    expect(books.map((b) => b.id)).toEqual(['home']);
    expect(await listAccounts(client)).toEqual([]);
    expect(await listCategories(client)).toEqual([]);
    expect(await getEntry(client, eid('e-1'))).toBeNull();

    // Now pass real existingIds and commit succeeds atomically
    const existing = await listExistingEntryIds(client);
    const okStmts = buildCsvImportStatements(samplePlan(), ms(600), existing);
    const okResult = await tracker.write(saveKeys.csvImport, okStmts);
    expect(okResult).toEqual({ saved: true });

    expect((await listBooks(client)).map((b) => b.id)).toContain('b-studio');
    expect((await listAccounts(client)).map((a) => a.id)).toContain('a-cheq');
    expect((await listCategories(client)).map((c) => c.id).sort()).toEqual(['c-coffee', 'c-food']);
    expect((await getEntry(client, eid('e-1')))?.amount).toBe(450);
  });
});

describe('CSV import keeps Budget links (story 96)', () => {
  it('saves a kept Manual Budget and Excluded Budgets on the imported Entry', async () => {
    client = await createMemoryClient();
    await migrate(client);
    const budget = testBudget({ currency: CAD });
    await client.transaction([budgetStatement(budget)]);
    const budgets = await listBudgets(client);
    const table = parseCsvText(
      [
        'id,account,amount,currency,date,kind,direction,status,category name,budget_id,excluded_budget_ids',
        `e-b,Cash,-5.00,CAD,2026-01-02,standard,outflow,posted,Dining,${budget.id},"${budget.id},gone"`,
      ].join('\n'),
    );
    if (!table.ok) throw new Error(table.error);
    const plan = buildImportPlan({
      table: table.value,
      format: 'v1',
      existingBooks: await listBooks(client),
      existingAccounts: await listAccounts(client),
      existingCategories: await listCategories(client),
      existingEntryIds: new Set(),
      existingBudgets: budgets,
      existingGoals: [],
      mainCurrency: CAD,
      now: ms(500),
      generateId: () => 'gen',
    });
    const tracker = createSaveTracker({ client, storage: createMemoryStorage() });
    expect(
      await tracker.write(saveKeys.csvImport, buildCsvImportStatements(plan, ms(500), new Set())),
    ).toEqual({
      saved: true,
    });
    const saved = await getEntry(client, eid('e-b'));
    expect(saved?.manualBudgetId).toBe(budget.id);
    expect(saved?.excludedBudgetIds).toEqual([budget.id]);
  });
});
