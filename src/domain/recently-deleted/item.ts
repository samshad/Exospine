import type { Account } from '../accounts/account';
import type { Book } from '../books/book';
import type { Budget } from '../budgets/budget';
import type { BudgetLimit } from '../budgets/limit';
import type { Category } from '../categories/category';
import type { CivilDate } from '../dates/civil-date';
import type { UtcMillis } from '../dates/instant';
import type { Entry } from '../entries/entry';
import type { Goal } from '../goals/goal';
import type { Loan } from '../loans/loan';
import type { CurrencyCode } from '../money/currency-code';
import type { SavedTitle } from '../saved-titles/saved-title';
import type { SavedReport } from '../reports/saved-report';
import type { TaxFiling } from '../tax/tax-filing';
import type { TaxRateRecord } from '../tax/tax-rate-record';

export const ITEM_TYPES = [
  'entry',
  'transfer',
  'account',
  'category',
  'book',
  'budget',
  'goal',
  'loan',
  'tax-rate',
  'saved-report',
  'tax-filing',
] as const;
export type ItemType = (typeof ITEM_TYPES)[number];

/** What each item type keeps so it can be put back whole (ADR 0020, spec "Item format"). */
export type ItemPayload =
  | { readonly type: 'entry'; readonly entry: Entry }
  /** Both halves, From (out) first; one half only when the other was already missing. */
  | { readonly type: 'transfer'; readonly halves: readonly [Entry] | readonly [Entry, Entry] }
  | { readonly type: 'account'; readonly account: Account }
  | {
      readonly type: 'category';
      readonly category: Category;
      readonly subcategories: readonly Category[];
      readonly savedTitles: readonly SavedTitle[];
      /** The Category Limits on the Category and its Subcategories; they come back with a live Budget. */
      readonly limits: readonly BudgetLimit[];
    }
  | { readonly type: 'book'; readonly book: Book }
  /** The Budget, its Category Limits and the Entries that were linked to it (Manual and excluded). */
  | {
      readonly type: 'budget';
      readonly budget: Budget;
      readonly limits: readonly BudgetLimit[];
      readonly manualEntryIds: readonly string[];
      readonly excludedEntryIds: readonly string[];
    }
  /** The Goal and its Scheduled linked Entries; Posted and Skipped Entries keep their link. */
  | { readonly type: 'goal'; readonly goal: Goal; readonly entries: readonly Entry[] }
  /** The Loan, its first Principal row and its waiting Installments: one item, restored whole. */
  | { readonly type: 'loan'; readonly loan: Loan; readonly entries: readonly Entry[] }
  /** A Tax Rate: its Name, Label, rate and archive state come back as deleted. */
  | { readonly type: 'tax-rate'; readonly taxRate: TaxRateRecord }
  /** A Saved Report: its name, report and place in the list come back as deleted. */
  | { readonly type: 'saved-report'; readonly report: SavedReport }
  /** An unmarked Tax Filing: its dates, label, Book and note come back as deleted. */
  | { readonly type: 'tax-filing'; readonly filing: TaxFiling };

/** One row of `recently_deleted`: a deleted thing, grouped with the others removed in one action. */
export interface RecentlyDeletedItem {
  readonly id: string;
  /** Shared by every item deleted in one action. */
  readonly groupId: string;
  readonly itemType: ItemType;
  readonly itemId: string;
  readonly payload: ItemPayload;
  /** Never empty. */
  readonly title: string;
  /** Summary only (never used to restore); null for items with no amount. */
  readonly amountMinor: number | null;
  readonly currency: CurrencyCode | null;
  readonly entryDate: CivilDate | null;
  /** Ids the payload names, for the delete guards (ADR 0020). */
  readonly accountIds: readonly string[];
  readonly categoryIds: readonly string[];
  readonly bookIds: readonly string[];
  readonly deletedAt: UtcMillis;
  readonly createdAt: UtcMillis;
  readonly updatedAt: UtcMillis;
}

/** What a Transfer or an Entry shows for an Account that is no longer there (non-spec wording). */
export const OTHER_ACCOUNT_NAME = 'Other account';
