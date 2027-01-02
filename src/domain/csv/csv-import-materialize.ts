import type { Account, AccountType } from '../accounts/account';
import { type Entry, entryDefaults, NO_TAX_FIELDS } from '../entries/entry';
import { type EntryKind, TAXED_ENTRY_KINDS } from '../entries/entry-facts';
import type { CurrencyCode } from '../money/currency-code';
import type { CsvFormat } from './csv-detect';
import { duplicateMatcher } from './csv-duplicates';
import { keptBudgetLinks, withDroppedLinksNote } from './csv-import-budget-links';
import { withCategoryKinds, withUncategorizedNote } from './csv-import-kinds';
import {
  accountTargetKey,
  IMPORTED_ACCOUNT_KEY,
  makeNewAccount,
  matchExistingAccount,
  type AccountTargetDraft,
} from './csv-import-match';
import { settleImportedTransfers } from './csv-import-transfers';
import type { AccountMappingItem, ImportOverrides, ImportPlan, PlanBase } from './csv-import-types';
import { keepUsedRecords } from './csv-import-used';
import { parseCsvRow, type ParsedImportRow } from './csv-parse-row';
import { bookOfRow } from './csv-row-book';

export function buildAccountDrafts(
  rows: readonly ParsedImportRow[],
  format: CsvFormat,
  existingAccounts: readonly Account[],
  mainCurrency: CurrencyCode,
  generateId: () => string,
): { rowAccountKeys: Map<number, string>; drafts: AccountTargetDraft[] } {
  const rowAccountKeys = new Map<number, string>();
  const draftMap = new Map<
    string,
    {
      label: string;
      currency: CurrencyCode | null;
      last4: string | null;
      type: AccountType;
      rowCount: number;
    }
  >();

  for (const row of rows) {
    const key = accountTargetKey(row, format);
    rowAccountKeys.set(row.rowNumber, key);
    const existing = draftMap.get(key);
    if (existing) {
      existing.rowCount++;
      if (existing.currency === null && row.currency !== null) existing.currency = row.currency;
    } else {
      const isImported = key === IMPORTED_ACCOUNT_KEY;
      draftMap.set(key, {
        label: isImported ? 'Imported Account' : row.accountName,
        currency: row.currency,
        last4: row.accountLast4,
        type: row.accountType,
        rowCount: 1,
      });
    }
  }

  let nextSort = existingAccounts.reduce((m, a) => Math.max(m, a.sortOrder + 1), 1);
  const drafts: AccountTargetDraft[] = [];
  for (const [key, info] of draftMap) {
    const isImported = key === IMPORTED_ACCOUNT_KEY;
    const matched = matchExistingAccount(
      info.label,
      info.currency,
      info.last4,
      isImported,
      existingAccounts,
    );
    const fallbackCurrency = matched?.currency ?? info.currency ?? mainCurrency;
    const newAccount = makeNewAccount(
      generateId(),
      info.label,
      fallbackCurrency,
      info.last4,
      info.type,
      nextSort++,
    );
    drafts.push({
      key,
      label: info.label,
      explicitCurrency: info.currency,
      last4: info.last4,
      accountType: info.type,
      defaultAccountId: matched?.id ?? null,
      newAccount,
      rowCount: info.rowCount,
    });
  }
  return { rowAccountKeys, drafts };
}

/** The file's tax for a taxed kind; any other kind is stored as the app writes it, without tax. */
function importedTax(kind: EntryKind, row: ParsedImportRow) {
  if (!(TAXED_ENTRY_KINDS as readonly EntryKind[]).includes(kind)) return NO_TAX_FIELDS;
  const { taxLabel, taxRate, taxAmount, taxIsManual } = row;
  return { taxRateId: null, taxLabel, taxRate, taxAmount, taxIsManual };
}

export function materializePlan(base: PlanBase, overrides: ImportOverrides): ImportPlan {
  const accOverrides = overrides.accountMappings ?? {};
  const catOverrides = overrides.categoryKinds ?? {};

  const accountByKey = new Map<string, Account>();
  const accountsToCreate: Account[] = [];
  const accountMappings: AccountMappingItem[] = [];

  for (const d of base.accountDrafts) {
    const choice = accOverrides[d.key];
    let chosenExisting: Account | null = null;
    if (choice === 'new') {
      chosenExisting = null;
    } else if (choice !== undefined) {
      chosenExisting = base.existingAccounts.find((a) => a.id === choice) ?? null;
    } else if (d.defaultAccountId !== null) {
      chosenExisting = base.existingAccounts.find((a) => a.id === d.defaultAccountId) ?? null;
    }

    const active = chosenExisting ?? d.newAccount;
    if (!chosenExisting) accountsToCreate.push(d.newAccount);
    accountByKey.set(d.key, active);
    accountMappings.push({
      key: d.key,
      label: d.label,
      currency: active.currency,
      last4: d.last4,
      accountType: d.accountType,
      matchedAccountId: chosenExisting?.id ?? null,
      newAccount: chosenExisting ? null : d.newAccount,
      isClosedMatch: chosenExisting?.isClosed ?? false,
      rowCount: d.rowCount,
    });
  }

  const skippedRows = [...base.parseSkipped];
  const duplicates = duplicateMatcher(base, overrides.duplicateChoices ?? {});
  const entryByRow = new Map<number, Entry>();
  let archivedCategories = 0;
  const archivedBookIds = new Set<string>();
  const droppedLinksById = new Map<string, readonly string[]>();

  for (const row of base.rows) {
    const accKey = base.rowAccountKeys.get(row.rowNumber);
    const account = accKey ? accountByKey.get(accKey) : undefined;
    const entryId = base.rowEntryIds.get(row.rowNumber);
    if (!account || !entryId) continue;
    const book = bookOfRow(base.bookByRow.get(row.rowNumber), account, base.existingBooks);

    // A waiting row's money is read now, all of it, in its Account's currency.
    let money = row;
    const waitingRaw = base.waitingRows.get(row.rowNumber);
    if (waitingRaw) {
      const reParsed = parseCsvRow(waitingRaw, {
        headers: base.tableHeaders,
        format: base.format,
        ...(base.bankMap ? { bankMap: base.bankMap } : {}),
        defaultCurrency: account.currency,
        ...(base.registry ? { registry: base.registry } : {}),
      });
      if (!reParsed.ok) {
        skippedRows.push(reParsed.error);
        continue;
      }
      money = reParsed.value;
    } else if (row.currency !== null && row.currency !== account.currency) {
      skippedRows.push(`Row ${String(row.rowNumber)}: Currency differs from the chosen account`);
      continue;
    }
    const { amount } = money;
    if (amount === null) {
      skippedRows.push(`Row ${String(row.rowNumber)}: Unable to parse amount`);
      continue;
    }
    const isTransfer =
      row.kind === 'transfer' || base.pairing.promotedTransferRows.has(row.rowNumber);
    const kind = isTransfer ? 'transfer' : row.kind;
    // Before anything counts the row: a skipped one is as if the file did not have it.
    if (row.id === null && duplicates.skips({ ...money, amount, kind }, account)) continue;

    const catPair = kind === 'standard' ? base.categoryByRow.get(row.rowNumber) : undefined;

    if (catPair && (catPair.category.isArchived || catPair.subcategory?.isArchived)) {
      archivedCategories++;
    }
    if (book.isArchived) archivedBookIds.add(book.id);

    const link = keptBudgetLinks(
      row,
      kind,
      account.currency,
      base.existingBudgets,
      base.existingGoals,
    );
    droppedLinksById.set(entryId, [...row.droppedLinks, ...link.dropped]);

    entryByRow.set(row.rowNumber, {
      // No Loan, Tax Filing or interest: an import reads none. Its own values follow.
      ...entryDefaults(base.now),
      id: entryId,
      accountId: account.id,
      categoryId: catPair ? catPair.category.id : null,
      subcategoryId: catPair?.subcategory ? catPair.subcategory.id : null,
      kind,
      direction: money.direction,
      status: row.status,
      amount,
      currency: account.currency,
      occurredOn: row.occurredOn,
      timeOfDay: row.timeOfDay,
      title: row.title,
      note: row.note,
      bookId: book.id,
      ...importedTax(kind, money),
      equivalentAmount: money.equivalentAmount,
      equivalentCurrency: money.equivalentCurrency,
      transferGroup: base.pairing.transferGroups.get(row.rowNumber) ?? null,
      goalId: link.goalId,
      manualBudgetId: link.manualBudgetId,
      excludedBudgetIds: link.excludedBudgetIds,
      ...row.schedule,
    });
  }

  const transfers = settleImportedTransfers(entryByRow, base.pairing, base.savedSides);
  const entriesToSave = transfers.entries;
  skippedRows.push(...transfers.skippedRows);
  // A half the settling leaves out counts for nothing.
  const droppedLinks = new Set(entriesToSave.flatMap((e) => droppedLinksById.get(e.id) ?? []));
  if (transfers.droppedGoal) droppedLinks.add('goal_id');
  const used = keepUsedRecords(entriesToSave, {
    categories: withCategoryKinds(base, catOverrides, entriesToSave),
    books: base.booksToCreate,
    accounts: accountsToCreate,
  });

  const closedIds = new Set<string | null>(
    [...accountByKey.values()].filter((a) => a.isClosed).map((a) => a.id),
  );

  return {
    format: base.format,
    booksToCreate: used.books,
    accountsToCreate: used.accounts,
    categoriesToCreate: used.categories,
    entriesToSave,
    attachmentsToSave: [],
    accountMappings,
    newCategories: used.categories,
    newBooks: used.books,
    notes: [
      ...withDroppedLinksNote(withUncategorizedNote(base, entryByRow), droppedLinks),
      ...transfers.notes,
    ],
    skippedRows,
    counts: {
      entriesToSave: entriesToSave.length,
      alreadyPresent: base.alreadyPresent,
      intoClosedAccounts: entriesToSave.filter((e) => closedIds.has(e.accountId)).length,
      archivedCategories,
      archivedBooks: entriesToSave.filter((e) => archivedBookIds.has(e.bookId)).length,
      oneSidedTransfers: transfers.oneSidedTransfers,
      rowsSkipped: skippedRows.length,
      duplicatesSkipped: duplicates.found.filter((d) => d.choice === 'skip').length,
    },
    possibleDuplicates: duplicates.found,
    overrides,
    _base: base,
  };
}
