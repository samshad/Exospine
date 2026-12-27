import { describe, expect, it } from 'vitest';
import { parseAccountId, type Account } from '../../accounts/account';
import { HOME_BOOK_ID, type Book } from '../../books/book';
import { parseCivilDate } from '../../dates/civil-date';
import { parseCategoryId, type Category } from '../../categories/category';
import { utcMillis } from '../../dates/instant';
import { parseEntryId, type Entry } from '../../entries/entry';
import { parseCurrencyCode } from '../../money/currency-code';
import { minorUnits } from '../../money/money';
import { parseTaxRate } from '../../tax/tax-rate';
import { buildImportPlan, detectCsvFormat, encodeEntriesCsv, parseCsvText } from '../index';

function mustOk<T>(res: { ok: true; value: T } | { ok: false; error: unknown }): T {
  if (!res.ok) throw new Error(`Expected ok, got err: ${String(res.error)}`);
  return res.value;
}

const usd = mustOk(parseCurrencyCode('USD'));
const cad = mustOk(parseCurrencyCode('CAD'));

const homeBook: Book = {
  id: HOME_BOOK_ID,
  name: 'Home',
  kind: 'personal',
  colour: null,
  icon: null,
  sortOrder: 0,
  isDefault: true,
  isArchived: false,
};

const travel: Category = {
  id: mustOk(parseCategoryId('cat-travel')),
  name: 'Travel',
  kind: 'expense',
  parentId: null,
  colour: null,
  icon: null,
  emoji: null,
  sortOrder: 0,
  isArchived: false,
};

function visa(id: string, last4: string | null, sortOrder: number): Account {
  return {
    id: mustOk(parseAccountId(id)),
    name: 'Visa',
    type: 'credit-card',
    last4,
    currency: usd,
    defaultBookId: HOME_BOOK_ID,
    colour: null,
    sortOrder,
    isDefault: false,
    isClosed: false,
  };
}

function entry(id: string, account: Account): Entry {
  return {
    id: mustOk(parseEntryId(id)),
    accountId: account.id,
    categoryId: travel.id,
    subcategoryId: null,
    kind: 'standard',
    direction: 'outflow',
    status: 'posted',
    amount: mustOk(minorUnits(2000)),
    currency: usd,
    occurredOn: mustOk(parseCivilDate('2026-03-01')),
    timeOfDay: null,
    title: 'Hotel',
    note: '',
    bookId: HOME_BOOK_ID,
    taxRateId: null,
    taxLabel: 'HST',
    taxRate: mustOk(parseTaxRate('15')),
    taxAmount: mustOk(minorUnits(261)),
    taxIsManual: false,
    equivalentAmount: mustOk(minorUnits(2700)),
    equivalentCurrency: cad,
    transferGroup: null,
    loanId: null,
    goalId: null,
    manualBudgetId: null,
    excludedBudgetIds: [],
    scheduleKind: null,
    dueOn: null,
    repeatEvery: null,
    repeatUnit: null,
    repeatEndOn: null,
    nextOccurrenceCreated: false,
    seriesId: null,
    seriesOn: null,
    seriesDay: null,
    taxFilingId: null,
    goalTakesOut: false,
    loanInterestAmount: null,
    createdAt: utcMillis(1000),
    updatedAt: utcMillis(1000),
  };
}

// The Account without digits comes last: it must not fall to the first of the name.
const accounts = [visa('v1234', '1234', 0), visa('v9999', '9999', 1), visa('v-none', null, 2)];
const entries = accounts.map((a, i) => entry(`e-${String(i)}`, a));
const exported = (list: readonly Entry[]) =>
  encodeEntriesCsv(
    list.map((e) => ({
      entry: e,
      account: accounts.find((a) => a.id === e.accountId) ?? null,
      category: travel,
      subcategory: null,
      book: homeBook,
    })),
  );

function planOf(text: string) {
  const table = mustOk(parseCsvText(text));
  return buildImportPlan({
    table,
    format: detectCsvFormat(table).format,
    existingBooks: [homeBook],
    existingAccounts: accounts,
    existingCategories: [travel],
    existingEntryIds: new Set(),
    existingBudgets: [],
    existingGoals: [],
    mainCurrency: usd,
    now: utcMillis(2000),
    generateId: () => 'gen',
  });
}

describe('an Exospine file with several Accounts of one name (#693 item 7)', () => {
  it('reads each Entry back into its own Account, with its tax and Equivalent', () => {
    const text = exported(entries);
    const plan = planOf(text);

    expect(plan.accountsToCreate).toEqual([]);
    expect(exported(plan.entriesToSave)).toBe(text);
    const saved = new Map(plan.entriesToSave.map((e) => [e.id, e]));
    for (const e of entries) {
      expect(saved.get(e.id)).toMatchObject({
        accountId: e.accountId,
        taxAmount: e.taxAmount,
        equivalentAmount: e.equivalentAmount,
        equivalentCurrency: e.equivalentCurrency,
        loanInterestAmount: null,
      });
    }
  });

  it.each(['Balance,2026-03-31,95.00', 'Saldo;31.03.2026;95,00'])(
    'reads the same Entries with the balance line %s further down',
    (balance) => {
      const text = exported(entries);
      const [header = '', first = '', ...rest] = text.split(/\r?\n/);
      const plan = planOf([header, first, balance, ...rest].join('\n'));

      expect(exported(plan.entriesToSave)).toBe(text);
      expect(plan.accountsToCreate).toEqual([]);
      expect(plan.skippedRows).toHaveLength(1);
      expect(plan.skippedRows[0]).toMatch(/^Row 3:/);
    },
  );
});
