import { validateTaxSettlement } from '../entries/tax-settlement';
import { AMOUNT_NOT_POSITIVE_TEXT } from '../money/amount-message';
import { keepUsedRecords } from './csv-import-used';
import type { ImportPlan } from './csv-import-types';

/**
 * The plan with every tax payment and refund checked as any other write of one is (#706). A refused
 * row is named among the skipped rows, and what only it needed is not created.
 */
export function withTaxRowsChecked(plan: ImportPlan): ImportPlan {
  const accounts = [...plan._base.existingAccounts, ...plan.accountsToCreate];
  const books = [...plan._base.existingBooks, ...plan.booksToCreate];
  const rowNumbers = new Map([...plan._base.rowEntryIds].map(([row, id]) => [id, row]));
  const refused: string[] = [];

  const entries = plan.entriesToSave.flatMap((entry) => {
    if (entry.kind !== 'tax-settlement') return [entry];
    // Its own stored row: a closed Account or an archived Book takes it, as it does every row.
    const checked = validateTaxSettlement(entry, { accounts, books, stored: entry });
    if (checked.ok) return [entry];
    // No file gets another problem this far; if one ever does, nothing of it is written.
    if (!checked.error.includes('amount-not-positive')) {
      throw new Error(`Invalid tax payment row: ${checked.error.join(', ')}`);
    }
    refused.push(`Row ${String(rowNumbers.get(entry.id))}: ${AMOUNT_NOT_POSITIVE_TEXT}`);
    return [];
  });

  const used = keepUsedRecords(entries, {
    categories: plan.categoriesToCreate,
    books: plan.booksToCreate,
    accounts: plan.accountsToCreate,
  });
  const closedIds = new Set<string>(accounts.filter((a) => a.isClosed).map((a) => a.id));
  const archivedIds = new Set<string>(books.filter((b) => b.isArchived).map((b) => b.id));
  const skippedRows = [...plan.skippedRows, ...refused];

  return {
    ...plan,
    entriesToSave: entries,
    skippedRows,
    accountsToCreate: used.accounts,
    booksToCreate: used.books,
    newBooks: used.books,
    categoriesToCreate: used.categories,
    newCategories: used.categories,
    counts: {
      ...plan.counts,
      entriesToSave: entries.length,
      intoClosedAccounts: entries.filter((e) => closedIds.has(e.accountId ?? '')).length,
      archivedBooks: entries.filter((e) => archivedIds.has(e.bookId)).length,
      rowsSkipped: skippedRows.length,
    },
  };
}
