import { describe, expect, it } from 'vitest';
import { parseAccountId, type Account } from '../../accounts/account';
import { HOME_BOOK_ID } from '../../books/book';
import { parseCategoryId, type Category } from '../../categories/category';
import { utcMillis } from '../../dates/instant';
import { parseCurrencyCode, type CurrencyCode } from '../../money/currency-code';
import {
  applyImportEdits,
  buildImportPlan,
  detectCsvFormat,
  parseCsvText,
  type ImportPlan,
} from '../index';

function mustOk<T>(res: { ok: true; value: T } | { ok: false; error: unknown }): T {
  if (!res.ok) throw new Error(`Expected ok, got err: ${String(res.error)}`);
  return res.value;
}

const usd = mustOk(parseCurrencyCode('USD'));
const jpy = mustOk(parseCurrencyCode('JPY'));
const yenId = mustOk(parseAccountId('acc-yen'));
const dollarId = mustOk(parseAccountId('acc-usd'));

function account(id: Account['id'], name: string, currency: CurrencyCode): Account {
  return {
    id,
    name,
    type: 'cash',
    last4: null,
    currency,
    defaultBookId: HOME_BOOK_ID,
    colour: null,
    sortOrder: 0,
    isDefault: false,
    isClosed: false,
  };
}
const accounts = [account(yenId, 'Yen', jpy), account(dollarId, 'Dollar', usd)];

const HEADER =
  'account,amount,currency,date,kind,direction,pair_id,category_name,subcategory_name,book';

function planFor(
  rows: readonly string[],
  existingCategories: readonly Category[] = [],
  mainCurrency: CurrencyCode = jpy,
): ImportPlan {
  const table = mustOk(parseCsvText([HEADER, ...rows].join('\n')));
  const { format } = detectCsvFormat(table);
  let seq = 0;
  return buildImportPlan({
    table,
    format,
    existingBooks: [],
    existingAccounts: accounts,
    existingCategories,
    existingEntryIds: new Set(),
    existingBudgets: [],
    existingGoals: [],
    mainCurrency,
    now: utcMillis(1000),
    generateId: () => `gen-${String(++seq)}`,
  });
}

/** The names Import Check lists and the save creates, which must be the same lists. */
function created(plan: ImportPlan) {
  expect(plan.newCategories).toEqual(plan.categoriesToCreate);
  expect(plan.newBooks).toEqual(plan.booksToCreate);
  return {
    categories: plan.categoriesToCreate.map((c) => c.name),
    books: plan.booksToCreate.map((b) => b.name),
    accounts: plan.accountsToCreate.map((a) => a.name),
  };
}

const mapped = (plan: ImportPlan) => plan.accountMappings.map((m) => [m.label, m.rowCount]);

const to = (plan: ImportPlan, choice: Account['id'] | 'new') =>
  applyImportEdits(plan, {
    accountMappings: { [plan.accountMappings[0]?.key ?? '']: choice },
  });

const nothing = { categories: [], books: [], accounts: [] };

describe('CSV import creates only what a saved Entry uses', () => {
  it('leaves nothing of a row refused at the second reading', () => {
    const plan = planFor(['Vault,-10.50,,2026-03-01,standard,,,Travel,Taxi,Studio']);
    expect(plan.entriesToSave).toEqual([]);
    expect(created(plan)).toEqual(nothing);
    expect(plan.skippedRows).toEqual([expect.stringMatching(/^Row \d+: /)]);
    expect(mapped(plan)).toEqual([['Vault', 1]]);
  });

  it('leaves nothing of a row whose currency differs from the chosen Account', () => {
    const plan = planFor(['Vault,-10.50,USD,2026-03-01,standard,,,Travel,Taxi,Studio']);
    expect(created(plan)).toEqual({
      categories: ['Travel', 'Taxi'],
      books: ['Studio'],
      accounts: ['Vault'],
    });
    const refused = to(plan, yenId);
    expect(refused.entriesToSave).toEqual([]);
    expect(created(refused)).toEqual(nothing);
    expect(refused.skippedRows).toEqual([
      expect.stringMatching(/^Row \d+: Currency differs from the chosen account$/),
    ]);
    expect(mapped(refused)).toEqual([['Vault', 1]]);
  });

  it('keeps what a refused row shares with a saved row', () => {
    const plan = planFor([
      'Vault,-10.50,,2026-03-01,standard,,,Travel,Taxi,Studio',
      'Vault,-20,,2026-03-02,standard,,,Travel,Taxi,Studio',
    ]);
    expect(plan.entriesToSave).toHaveLength(1);
    expect(created(plan)).toEqual({
      categories: ['Travel', 'Taxi'],
      books: ['Studio'],
      accounts: ['Vault'],
    });
    expect(mapped(plan)).toEqual([['Vault', 2]]);
  });

  it('keeps the parent of a used Subcategory and drops an unused sister', () => {
    const plan = planFor([
      'Vault,-20,,2026-03-01,standard,,,Travel,Taxi,',
      'Vault,-10.50,,2026-03-02,standard,,,Travel,Train,',
    ]);
    expect(created(plan).categories).toEqual(['Travel', 'Taxi']);
  });

  it('keeps a used new Subcategory under an existing Category', () => {
    const travel: Category = {
      id: mustOk(parseCategoryId('cat-travel')),
      name: 'Travel',
      kind: 'expense',
      parentId: null,
      colour: null,
      icon: null,
      emoji: null,
      sortOrder: 1,
      isArchived: false,
    };
    const plan = planFor(
      [
        'Vault,-20,,2026-03-01,standard,,,Travel,Taxi,',
        'Vault,-10.50,,2026-03-02,standard,,,Travel,Train,',
      ],
      [travel],
    );
    expect(created(plan).categories).toEqual(['Taxi']);
  });

  it('brings a Category and Book back with the chosen Kind when the row turns valid', () => {
    const plan = planFor(['Vault,-10.50,,2026-03-01,standard,,,Travel,Taxi,Studio'], [], usd);
    const valid = {
      categories: ['Travel', 'Taxi'],
      books: ['Studio'],
      accounts: ['Vault'],
    };
    expect(created(plan)).toEqual(valid);

    const asIncome = applyImportEdits(plan, { categoryKinds: { travel: 'income' } });
    const refused = to(asIncome, yenId);
    expect(created(refused)).toEqual(nothing);
    expect(mapped(refused)).toEqual([['Vault', 1]]);

    const back = to(refused, dollarId);
    expect(created(back)).toEqual({ ...valid, accounts: [] });
    expect(back.newCategories.map((c) => c.kind)).toEqual(['income', 'income']);
    expect(mapped(back)).toEqual([['Vault', 1]]);

    expect(created(to(back, yenId))).toEqual(nothing);
    expect(created(to(back, 'new'))).toEqual(valid);
  });

  it('keeps both new Accounts of a Transfer', () => {
    const plan = planFor([
      'Vault,-30,,2026-03-01,transfer,outflow,p1,,,',
      'Safe,30,,2026-03-01,transfer,inflow,p1,,,',
    ]);
    expect(plan.entriesToSave).toHaveLength(2);
    expect(created(plan)).toEqual({ ...nothing, accounts: ['Vault', 'Safe'] });
  });
});
