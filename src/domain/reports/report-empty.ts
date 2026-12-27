import type { Account } from '../accounts/account';
import type { Book } from '../books/book';
import { hasBusinessBook } from '../books/book-scope';
import type { CurrencyCode } from '../money/currency-code';
import { inRecentlyDeleted } from '../recently-deleted/in-recently-deleted';
import type { RecentlyDeletedItem } from '../recently-deleted/item';
import type { ReportFilter } from './report-filter';

/** Why an empty report may be empty: a group whose chosen items were all deleted. */
export interface DeletedGroupLine {
  readonly group: 'account' | 'category' | 'book';
  readonly count: 'one' | 'several';
  /** True when every one of them is still in Recently Deleted. */
  readonly restorable: boolean;
}

/** The ids that still name a record, closed Accounts and archived Categories and Books included. */
export interface KnownIds {
  readonly accountIds: ReadonlySet<string>;
  readonly categoryIds: ReadonlySet<string>;
  readonly bookIds: ReadonlySet<string>;
}

/** The line for one group: its chosen ids when every one is gone, else none. */
function groupLine(
  group: DeletedGroupLine['group'],
  chosen: readonly string[],
  mains: number,
  isKnown: (id: string) => boolean,
  binned: readonly RecentlyDeletedItem[],
): DeletedGroupLine | null {
  if (chosen.length === 0 || chosen.some(isKnown)) return null;
  return {
    group,
    count: mains === 1 ? 'one' : 'several',
    restorable: chosen.every((id) => inRecentlyDeleted(binned, group, id)),
  };
}

/**
 * One line per group (Accounts, Categories, Books) whose chosen items are all deleted. Restorable
 * when each is in Recently Deleted: a Subcategory deleted with its Category sits only in the
 * Category's item; an Account's item holds its default Book, which is not a deleted Book. A group
 * that still has one live item gets no line. A Home or Business pick always resolves.
 */
export function deletedGroupLines(
  f: ReportFilter,
  known: KnownIds,
  binned: readonly RecentlyDeletedItem[],
): DeletedGroupLine[] {
  const categories = [...f.categoryIds, ...f.subcategoryIds];
  const bookPicks: readonly string[] = f.books;
  const named = bookPicks.every((pick) => pick !== 'home' && pick !== 'business');
  const lines = [
    groupLine(
      'account',
      f.accountIds,
      f.accountIds.length,
      (id) => known.accountIds.has(id),
      binned,
    ),
    groupLine(
      'category',
      categories,
      f.categoryIds.length > 0 ? f.categoryIds.length : categories.length,
      (id) => known.categoryIds.has(id),
      binned,
    ),
    groupLine(
      'book',
      named ? bookPicks : [],
      bookPicks.length,
      (id) => known.bookIds.has(id),
      binned,
    ),
  ];
  return lines.filter((line): line is DeletedGroupLine => line !== null);
}

/**
 * True when the Book picks name "Business" but no Business Book is left, active or archived, and
 * Home is not picked: the report can match nothing, and its Book section is hidden, so the person
 * needs a line saying why.
 */
export function noBusinessBooksLeft(
  f: Pick<ReportFilter, 'books'>,
  books: readonly Pick<Book, 'kind'>[],
): boolean {
  const picks: readonly string[] = f.books;
  return picks.includes('business') && !picks.includes('home') && !hasBusinessBook(books);
}

/**
 * The currencies of the chosen Accounts that still exist; null when none is chosen or every chosen
 * one is deleted (nothing to compare a currency with).
 */
export function chosenAccountCurrencies(
  accountIds: readonly string[],
  accounts: readonly Pick<Account, 'id' | 'currency'>[],
): ReadonlySet<CurrencyCode> | null {
  const used = new Set(
    accounts.filter((a) => accountIds.includes(a.id)).map((account) => account.currency),
  );
  return used.size === 0 ? null : used;
}

/** The chosen currencies no chosen Account uses; empty while no chosen Account exists. */
export function unusedCurrencies(f: ReportFilter, accounts: readonly Account[]): CurrencyCode[] {
  const used = chosenAccountCurrencies(f.accountIds, accounts);
  return used === null ? [] : f.currencies.filter((code) => !used.has(code));
}
