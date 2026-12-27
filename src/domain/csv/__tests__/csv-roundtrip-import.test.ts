import { describe, expect, it } from 'vitest';

import { parseAccountId, type Account } from '../../accounts/account';
import { utcMillis } from '../../dates/instant';
import { parseEntryId, type Entry } from '../../entries/entry';
import { parseCurrencyCode } from '../../money/currency-code';
import { minorUnits } from '../../money/money';
import {
  buildImportPlan,
  detectCsvFormat,
  encodeEntriesCsv,
  parseCsvText,
  type CsvExportRow,
} from '../index';
import {
  bizBook,
  cad,
  checking,
  coffeeSub,
  foodCat,
  homeBook,
  jpy,
  mustOk,
  newerStandard,
  olderTransfer,
  scheduledCorrection,
  usd,
  wallet,
} from './csv-roundtrip-fixtures';

const kwd = mustOk(parseCurrencyCode('KWD'));

const kuwaitCash: Account = {
  ...wallet,
  id: mustOk(parseAccountId('acc-kwd')),
  name: 'Kuwait Cash',
  currency: kwd,
  sortOrder: 2,
};

const tokyoBank: Account = {
  ...wallet,
  id: mustOk(parseAccountId('acc-bnk')),
  name: 'Tokyo Bank',
  type: 'savings',
  sortOrder: 3,
};

/** 12.500 KWD (3 decimals), with a note of two lines. */
const kuwaitExpense: Entry = {
  ...newerStandard,
  id: mustOk(parseEntryId('e-4')),
  accountId: kuwaitCash.id,
  amount: mustOk(minorUnits(12500)),
  currency: kwd,
  occurredOn: scheduledCorrection.occurredOn,
  title: 'Souq',
  note: 'Dates\nand "saffron", two bags',
  taxRateId: null,
  taxLabel: null,
  taxRate: null,
  taxAmount: null,
  taxIsManual: false,
  equivalentAmount: null,
  equivalentCurrency: null,
  manualBudgetId: null,
  excludedBudgetIds: [],
  createdAt: utcMillis(3000),
  updatedAt: utcMillis(3000),
};

/** The money that left, for the half `olderTransfer` received. */
const transferOut: Entry = {
  ...olderTransfer,
  id: mustOk(parseEntryId('e-0')),
  accountId: tokyoBank.id,
  direction: 'outflow',
  createdAt: utcMillis(900),
  updatedAt: utcMillis(900),
};

const linked: Entry = { ...newerStandard, goalId: 'g-1' };

const plain = { category: null, subcategory: null, book: homeBook };

const rows: CsvExportRow[] = [
  {
    entry: linked,
    account: checking,
    category: foodCat,
    subcategory: coffeeSub,
    book: bizBook,
  },
  {
    entry: kuwaitExpense,
    account: kuwaitCash,
    category: foodCat,
    subcategory: coffeeSub,
    book: bizBook,
  },
  { ...plain, entry: scheduledCorrection, account: wallet },
  { ...plain, entry: olderTransfer, account: wallet },
  { ...plain, entry: transferOut, account: tokyoBank },
];

function importExported(exported = rows) {
  const parsed = mustOk(parseCsvText(encodeEntriesCsv(exported)));
  const detected = detectCsvFormat(parsed);
  let seq = 0;
  const plan = buildImportPlan({
    table: parsed,
    format: detected.format,
    existingBooks: [homeBook, bizBook],
    existingAccounts: [checking, wallet, kuwaitCash, tokyoBank],
    existingCategories: [foodCat, coffeeSub],
    existingEntryIds: new Set(),
    existingBudgets: [
      { id: 'b-1', kind: 'manual', currency: usd },
      { id: 'b-2', kind: 'automatic', currency: usd },
      { id: 'b-3', kind: 'automatic', currency: usd },
    ],
    existingGoals: [{ id: 'g-1', currency: usd }],
    mainCurrency: usd,
    now: utcMillis(9000),
    generateId: () => `gen-${String(++seq)}`,
  });
  const saved = (entry: Entry) => plan.entriesToSave.find((e) => e.id === entry.id);
  return { detected, plan, saved };
}

describe('an exported Entries CSV imported again', () => {
  it('saves every row into what is there already, with no link dropped', () => {
    const { detected, plan } = importExported();

    expect(detected.format).toBe('v1');
    expect(plan.counts.entriesToSave).toBe(5);
    expect(plan.entriesToSave.map((e) => e.id)).toEqual(['e-0', 'e-1', 'e-2', 'e-3', 'e-4']);
    expect(plan.counts.rowsSkipped).toBe(0);
    expect(plan.counts.oneSidedTransfers).toBe(0);
    expect(plan.accountsToCreate).toHaveLength(0);
    expect(plan.categoriesToCreate).toHaveLength(0);
    expect(plan.booksToCreate).toHaveLength(0);
    expect(plan.notes.filter((n) => n.startsWith('Dropped unsupported links'))).toEqual([]);
  });

  it('keeps every field of an expense, with its Goal and Budget links', () => {
    const { saved } = importExported();

    expect(saved(linked)).toMatchObject({
      id: newerStandard.id,
      accountId: checking.id,
      categoryId: foodCat.id,
      subcategoryId: coffeeSub.id,
      kind: 'standard',
      direction: 'outflow',
      status: 'posted',
      amount: newerStandard.amount,
      currency: usd,
      occurredOn: newerStandard.occurredOn,
      timeOfDay: newerStandard.timeOfDay,
      title: '=Coffee Shop',
      note: 'Morning latte',
      bookId: bizBook.id,
      taxLabel: 'HST',
      taxRate: newerStandard.taxRate,
      taxAmount: newerStandard.taxAmount,
      taxIsManual: true,
      equivalentAmount: newerStandard.equivalentAmount,
      equivalentCurrency: cad,
      goalId: 'g-1',
      manualBudgetId: 'b-1',
      excludedBudgetIds: ['b-2', 'b-3'],
    });
  });

  it('keeps 3 decimals of a KWD amount and the line break in a note', () => {
    const { saved } = importExported();

    expect(saved(kuwaitExpense)).toMatchObject({
      accountId: kuwaitCash.id,
      amount: 12500,
      currency: kwd,
      note: 'Dates\nand "saffron", two bags',
    });
  });

  it('keeps both halves of a Transfer in one pair, with their amounts', () => {
    const { saved } = importExported();

    expect(saved(olderTransfer)).toMatchObject({
      accountId: wallet.id,
      kind: 'transfer',
      direction: 'inflow',
      amount: 1500,
      currency: jpy,
      transferGroup: 'tg-1',
    });
    expect(saved(transferOut)).toMatchObject({
      accountId: tokyoBank.id,
      kind: 'transfer',
      direction: 'outflow',
      amount: 1500,
      currency: jpy,
      transferGroup: 'tg-1',
    });
  });

  it('keeps the pair of a Transfer half whose other half is not in the file', () => {
    const { plan, saved } = importExported([{ ...plain, entry: olderTransfer, account: wallet }]);

    expect(plan.counts.oneSidedTransfers).toBe(1);
    expect(saved(olderTransfer)).toMatchObject({ amount: 1500, transferGroup: 'tg-1' });
  });

  it('keeps a Balance Correction without its schedule, and says so once', () => {
    const { plan, saved } = importExported();

    expect(saved(scheduledCorrection)).toMatchObject({
      id: scheduledCorrection.id,
      kind: 'balance-correction',
      status: 'skipped',
      accountId: wallet.id,
      direction: scheduledCorrection.direction,
      amount: scheduledCorrection.amount,
      scheduleKind: null,
      dueOn: null,
      repeatEvery: null,
      repeatUnit: null,
      repeatEndOn: null,
      nextOccurrenceCreated: false,
      seriesId: null,
      seriesOn: null,
      seriesDay: null,
    });
    expect(
      plan.notes.filter((n) => n === 'Balance corrections will be imported without their schedule'),
    ).toHaveLength(1);
  });
});
