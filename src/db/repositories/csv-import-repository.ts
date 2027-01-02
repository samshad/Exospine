import {
  type BuildImportPlanInput,
  ENTRY_DIRECTIONS,
  ENTRY_KINDS,
  type ImportPlan,
  minorUnits,
  oneOf,
  parseAccountId,
  parseCategoryId,
  parseCivilDate,
  parseCurrencyCode,
  type UtcMillis,
} from '@/domain';

import type { ReadClient, Statement } from '../client/db-client';
import { createAccountStatements } from './accounts-repository';
import { importAttachmentStatement } from './attachments-repository';
import { createBookStatement } from './books-repository';
import { createCategoryStatement } from './categories-repository';
import { createEntryStatement } from './entries-repository';
import type { EntryRow } from './entry-row';

/** Every Entry id currently stored in SQLite (used to skip duplicates on CSV import). */
export async function listExistingEntryIds(client: ReadClient): Promise<Set<string>> {
  const rows = await client.query<{ id: string }>('SELECT id FROM entries');
  return new Set(rows.map((r) => r.id));
}

type SavedHalf = NonNullable<BuildImportPlanInput['existingTransferHalves']>[number];

/** The saved Transfer halves, from the same rows as `listExistingEntryIds`, with what an import checks them by. */
export async function listSavedTransferHalves(client: ReadClient): Promise<SavedHalf[]> {
  const rows = await client.query<
    Pick<
      EntryRow,
      | 'transfer_group'
      | 'direction'
      | 'amount'
      | 'currency'
      | 'account_id'
      | 'goal_id'
      | 'goal_takes_out'
    >
  >(
    `SELECT transfer_group, direction, amount, currency, account_id, goal_id, goal_takes_out
     FROM entries WHERE kind = 'transfer' AND transfer_group IS NOT NULL`,
  );
  return rows.flatMap((row) => {
    const direction = oneOf(ENTRY_DIRECTIONS, row.direction);
    const amount = minorUnits(row.amount);
    const currency = parseCurrencyCode(row.currency);
    const account = row.account_id === null ? null : parseAccountId(row.account_id);
    if (direction === null || !amount.ok || !currency.ok) return [];
    return [
      {
        transferGroup: row.transfer_group,
        direction,
        amount: amount.value,
        currency: currency.value,
        accountId: account?.ok ? account.value : null,
        goalId: row.goal_id,
        goalTakesOut: row.goal_takes_out === 1,
      },
    ];
  });
}

type SavedEntryFact = NonNullable<BuildImportPlanInput['existingEntryFacts']>[number];

/** What a row without an id is matched with: Posted and Scheduled Entries of an Account. */
export async function listSavedEntryFacts(client: ReadClient): Promise<SavedEntryFact[]> {
  const rows = await client.query<
    Pick<
      EntryRow,
      | 'account_id'
      | 'occurred_on'
      | 'direction'
      | 'amount'
      | 'title'
      | 'kind'
      | 'category_id'
      | 'subcategory_id'
    >
  >(
    `SELECT account_id, occurred_on, direction, amount, title, kind, category_id, subcategory_id
     FROM entries
     WHERE account_id IS NOT NULL AND status <> 'skipped'
     ORDER BY created_at, id`,
  );
  return rows.flatMap((row) => {
    const account = row.account_id === null ? null : parseAccountId(row.account_id);
    const occurredOn = parseCivilDate(row.occurred_on);
    const direction = oneOf(ENTRY_DIRECTIONS, row.direction);
    const amount = minorUnits(row.amount);
    const kind = oneOf(ENTRY_KINDS, row.kind);
    if (!account?.ok || !occurredOn.ok || direction === null || !amount.ok) return [];
    if (kind === null) return [];
    const category = row.category_id === null ? null : parseCategoryId(row.category_id);
    const sub = row.subcategory_id === null ? null : parseCategoryId(row.subcategory_id);
    return [
      {
        accountId: account.value,
        occurredOn: occurredOn.value,
        direction,
        amount: amount.value,
        title: row.title,
        kind,
        categoryId: category?.ok ? category.value : null,
        subcategoryId: sub?.ok ? sub.value : null,
      },
    ];
  });
}

/**
 * Builds one atomic batch for CSV import: Books -> Accounts -> parent Categories ->
 * Subcategories -> Entries in file order -> their Attachments, skipping any existing Entry ids.
 */
export function buildCsvImportStatements(
  plan: ImportPlan,
  now: UtcMillis,
  existingEntryIds?: ReadonlySet<string>,
): Statement[] {
  const books = plan.booksToCreate.map((book) => createBookStatement(book, now));
  const accounts = plan.accountsToCreate.flatMap((account) =>
    createAccountStatements(account, null, now),
  );
  const parentCategories = plan.categoriesToCreate
    .filter((category) => category.parentId === null)
    .map((category) => createCategoryStatement(category, now));
  const subcategories = plan.categoriesToCreate
    .filter((category) => category.parentId !== null)
    .map((category) => createCategoryStatement(category, now));
  const entries = plan.entriesToSave
    .filter((entry) => !existingEntryIds?.has(entry.id))
    .map((entry) => createEntryStatement(entry));
  const attachments = plan.attachmentsToSave
    .filter((attachment) => !existingEntryIds?.has(attachment.entryId))
    .map(importAttachmentStatement);

  return [...books, ...accounts, ...parentCategories, ...subcategories, ...entries, ...attachments];
}
