import {
  type Account,
  type Book,
  type Category,
  type CivilDate,
  type CurrencyCode,
  type Entry,
  namedEntryBuilder,
  type RecentlyDeletedItem,
  type ReportFilter,
  deletedGroupLines,
  noBusinessBooksLeft,
  unusedCurrencies,
} from '@/domain';
import { buildEntryListItems } from '@/domain/entries/entry-list-items';
import { refundTagLabel } from '@/components/domain/loan-tag';

import {
  deletedLineText,
  noAccountUsesLineText,
  NO_BUSINESS_BOOKS_TEXT,
} from '../model/custom-report-texts';
import type { ReportChipNames, ReportListItem } from '../model/report-types';

/** Every matching Entry by day, newest day first (a report holds no Transfers). */
export function reportListItems(
  entries: readonly Entry[],
  today: CivilDate,
  hasMore: boolean,
  accounts: readonly Account[],
  categories: readonly Category[],
  categoryById: ReadonlyMap<string, Category>,
  main: CurrencyCode | null | undefined,
): ReportListItem[] {
  const named = namedEntryBuilder(accounts, categories);
  return buildEntryListItems(
    entries.map((entry) => ({ type: 'entry' as const, entry })),
    'newest',
    today,
    hasMore,
    main,
  ).flatMap((item): ReportListItem[] => {
    if (item.type === 'day') return [item];
    if (item.row.type !== 'entry') return [];
    const { entry } = item.row;
    const kind =
      (entry.categoryId === null ? undefined : categoryById.get(entry.categoryId))?.kind ?? null;
    return [{ type: 'entry', ...named(entry), tagLabel: refundTagLabel(entry, kind) }];
  });
}

/** The names the chips read: Accounts, Categories (Subcategories too) and Books by id. */
export function chipNames(
  accounts: readonly Account[],
  categories: readonly Category[],
  books: readonly Book[],
): ReportChipNames {
  return {
    accounts: new Map(accounts.map((account) => [account.id, account.name])),
    categories: new Map(categories.map((category) => [category.id, category.name])),
    books: new Map(books.map((book) => [book.id, book.name])),
  };
}

/** The lines under "No entries match.": deleted picks, a currency no chosen Account uses, no Business Book. */
export function emptyLines(
  f: ReportFilter,
  accounts: readonly Account[],
  categories: readonly Category[],
  books: readonly Book[],
  binned: readonly RecentlyDeletedItem[],
): string[] {
  const known = {
    accountIds: new Set<string>(accounts.map((account) => account.id)),
    categoryIds: new Set<string>(categories.map((category) => category.id)),
    bookIds: new Set<string>(books.map((book) => book.id)),
  };
  return [
    ...deletedGroupLines(f, known, binned).map(deletedLineText),
    ...unusedCurrencies(f, accounts).map(noAccountUsesLineText),
    ...(noBusinessBooksLeft(f, books) ? [NO_BUSINESS_BOOKS_TEXT] : []),
  ];
}
