import { utcMillis, type UtcMillis } from '../dates/instant';
import { entryDescription, type Entry } from '../entries/entry';
import {
  type BinShape,
  budgetRemovedRows,
  categoryLimitRows,
  describeBudget,
} from './bundle-budget';
export { limitRemovedRow, limitRowId } from './bundle-budget';
import { describeGoal, goalRemovedRows } from './bundle-goal';
import { describeLoan, loanRemovedRows } from './bundle-loan';
import { describeSavedReport, savedReportRemovedRows } from './bundle-saved-report';
import {
  describeTaxFiling,
  type TaxFilingDeleteTarget,
  taxFilingRemovedRows,
} from './bundle-tax-filing';
import { describeTaxRate, taxRateRemovedRows } from './bundle-tax-rate';
import { entryCategoryIds } from './bundle-transfer';
import type { ItemPayload, RecentlyDeletedItem } from './item';
import { nextStamp } from './restore-stamp';

/** Something being deleted, with the names its title needs. */
export type DeleteTarget =
  | { readonly type: 'entry'; readonly entry: Entry; readonly categoryName: string | null }
  | {
      readonly type: 'transfer';
      /** Both halves From first, or the one half left. */
      readonly halves: readonly [Entry] | readonly [Entry, Entry];
      readonly fromName: string;
      readonly toName: string;
    }
  | TaxFilingDeleteTarget
  | Exclude<ItemPayload, { type: 'entry' | 'transfer' | 'tax-filing' }>;

/**
 * `recently_deleted` marks the removal of a bin item itself (Undo, restore, Delete forever);
 * `budget_category_limits` rows have no `id`, so their row id is `<budgetId>:<categoryId>`.
 */
export type MarkerTable =
  | 'entries'
  | 'accounts'
  | 'categories'
  | 'books'
  | 'budgets'
  | 'goals'
  | 'loans'
  | 'tax_rates'
  | 'saved_reports'
  | 'tax_filings'
  | 'entry_attachments'
  | 'budget_category_limits'
  | 'saved_titles'
  | 'custom_currencies'
  | 'recently_deleted';

/** Proof a row was removed on purpose, so sync does not bring it back (02 §5.2.5). */
export interface DeleteMarker {
  readonly id: string;
  readonly tableName: MarkerTable;
  readonly rowId: string;
  readonly deletedAt: UtcMillis;
}

/**
 * The Delete Marker for one removed row: id `<prefix>:<table>:<rowId>`, where `prefix` is the
 * delete group, the bulk action or `merge:<sourceId>`; stamped `nextStamp(now, row.updatedAt)`.
 */
export function deleteMarker(prefix: string, row: RemovedRow, now: UtcMillis): DeleteMarker {
  return {
    id: `${prefix}:${row.table}:${row.id}`,
    tableName: row.table,
    rowId: row.id,
    deletedAt: nextStamp(now, row.updatedAt),
  };
}

export interface DeleteBundle {
  readonly groupId: string;
  readonly items: readonly RecentlyDeletedItem[];
  /** One per removed row. */
  readonly markers: readonly DeleteMarker[];
}

/** One removed row, as its Delete Marker needs it. */
export interface RemovedRow {
  readonly table: MarkerTable;
  readonly id: string;
  readonly updatedAt: number;
}

/** The id of the bin item a delete action makes for one row: the group id and the row id. */
export const binItemId = (groupId: string, itemId: string): string => `${groupId}:${itemId}`;

/**
 * The rows an action removes. Account, Book, Category and Saved Title rows carry no change time
 * here: their delete statements stamp the markers in SQL from the live rows (`NEXT_STAMP`).
 */
function removedRows(target: DeleteTarget): RemovedRow[] {
  switch (target.type) {
    case 'entry':
      return [{ table: 'entries', id: target.entry.id, updatedAt: target.entry.updatedAt }];
    case 'transfer':
      return target.halves.map((half) => ({
        table: 'entries',
        id: half.id,
        updatedAt: half.updatedAt,
      }));
    case 'account':
      return [{ table: 'accounts', id: target.account.id, updatedAt: 0 }];
    case 'book':
      return [{ table: 'books', id: target.book.id, updatedAt: 0 }];
    case 'budget':
      return budgetRemovedRows(target);
    case 'goal':
      return goalRemovedRows(target);
    case 'loan':
      return loanRemovedRows(target);
    case 'tax-rate':
      return taxRateRemovedRows(target);
    case 'saved-report':
      return savedReportRemovedRows(target);
    case 'tax-filing':
      return taxFilingRemovedRows(target);
    case 'category':
      return [
        { table: 'categories', id: target.category.id, updatedAt: 0 },
        ...target.subcategories.map((sub) => ({
          table: 'categories' as const,
          id: sub.id,
          updatedAt: 0,
        })),
        ...target.savedTitles.map((title) => ({
          table: 'saved_titles' as const,
          id: title.id,
          updatedAt: 0,
        })),
        ...categoryLimitRows(target),
      ];
  }
}

function describe(target: DeleteTarget): BinShape {
  const none = { amountMinor: null, currency: null, entryDate: null };
  switch (target.type) {
    case 'entry': {
      const { entry } = target;
      return {
        itemType: 'entry',
        itemId: entry.id,
        payload: { type: 'entry', entry },
        title: entryDescription(entry, target.categoryName),
        amountMinor: entry.amount,
        currency: entry.currency,
        entryDate: entry.occurredOn,
        accountIds: entry.accountId === null ? [] : [entry.accountId],
        categoryIds: entryCategoryIds(entry),
        bookIds: [entry.bookId],
      };
    }
    case 'transfer': {
      const [first] = target.halves;
      const ids = <T>(pick: (half: Entry) => T | null): T[] => [
        ...new Set(target.halves.map(pick).filter((id) => id !== null)),
      ];
      return {
        itemType: 'transfer',
        itemId: first.transferGroup ?? first.id,
        payload: { type: 'transfer', halves: target.halves },
        title: `${target.fromName} → ${target.toName}`,
        amountMinor: first.amount,
        currency: first.currency,
        entryDate: first.occurredOn,
        accountIds: ids((half) => half.accountId),
        categoryIds: [],
        bookIds: ids((half) => half.bookId),
      };
    }
    case 'account':
      return {
        ...none,
        itemType: 'account',
        itemId: target.account.id,
        payload: { type: 'account', account: target.account },
        title: target.account.name,
        accountIds: [target.account.id],
        categoryIds: [],
        bookIds: target.account.defaultBookId === null ? [] : [target.account.defaultBookId],
      };
    case 'category':
      return {
        ...none,
        itemType: 'category',
        itemId: target.category.id,
        payload: target,
        title: target.category.name,
        accountIds: [],
        categoryIds: [target.category.id, ...target.subcategories.map((sub) => sub.id)],
        bookIds: [],
      };
    case 'budget':
      return describeBudget(target);
    case 'goal':
      return describeGoal(target);
    case 'loan':
      return describeLoan(target);
    case 'tax-rate':
      return describeTaxRate(target);
    case 'saved-report':
      return describeSavedReport(target);
    case 'tax-filing':
      return describeTaxFiling(target);
    case 'book':
      return {
        ...none,
        itemType: 'book',
        itemId: target.book.id,
        payload: { type: 'book', book: target.book },
        title: target.book.name,
        accountIds: [],
        categoryIds: [],
        bookIds: [target.book.id],
      };
  }
}

/**
 * One delete action as it is written: each Entry is one item, a Transfer is one item holding
 * both halves, and every item shares `groupId` (ADR 0020). Each removed row gets a marker stamped
 * `max(now, row.updatedAt + 1)`, so the delete wins over a row changed by a Device with a fast
 * clock; an item is stamped with the latest of its markers. Account, Book and Category rows are
 * stamped again in SQL by their guarded delete statements, from the live rows.
 */
export function buildDeleteBundle(
  targets: readonly DeleteTarget[],
  now: UtcMillis,
  groupId: string,
): DeleteBundle {
  const items: RecentlyDeletedItem[] = [];
  const markers: DeleteMarker[] = [];
  for (const target of targets) {
    const own = removedRows(target).map((row) => deleteMarker(groupId, row, now));
    markers.push(...own);
    const deletedAt = utcMillis(Math.max(now, ...own.map((marker) => marker.deletedAt)));
    const shape = describe(target);
    items.push({
      ...shape,
      id: binItemId(groupId, shape.itemId),
      groupId,
      deletedAt,
      createdAt: deletedAt,
      updatedAt: deletedAt,
    });
  }
  return { groupId, items, markers };
}
