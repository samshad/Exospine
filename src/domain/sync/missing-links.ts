import { HOME_BOOK_ID } from '../books/book';
import { jsonStringList } from '../json-string-list';
import type { BackupData } from '../snapshot/backup-row-schemas';

type Link = readonly [id: string | null, targets: ReadonlySet<string>];

const ids = (rows: readonly { readonly id: string }[]): Set<string> =>
  new Set(rows.map((row) => row.id));

/**
 * How many rows name an Account, Book, Category, Goal, Loan or Budget that is neither stored nor
 * in Recently Deleted.
 */
export function countMissingLinks(data: BackupData): number {
  const binned = data.recently_deleted.flatMap((item) =>
    item.item_type === 'category'
      ? [item.item_id, ...jsonStringList(item.category_ids)]
      : [item.item_id],
  );
  const known = (rows: readonly { readonly id: string }[], ...more: string[]) =>
    new Set([...ids(rows), ...binned, ...more]);
  const accounts = known(data.accounts);
  const books = known(data.books, HOME_BOOK_ID);
  const categories = known(data.categories);
  const goals = known(data.goals);
  const loans = known(data.loans);
  const budgets = known(data.budgets);
  const rows: readonly (readonly Link[])[] = [
    ...data.entries.map((row): Link[] => [
      [row.account_id, accounts],
      [row.book_id, books],
      [row.category_id, categories],
      [row.subcategory_id, categories],
      [row.goal_id, goals],
      [row.loan_id, loans],
    ]),
    ...data.accounts.map((row): Link[] => [[row.default_book_id, books]]),
    ...data.tax_filings.map((row): Link[] => [[row.book_id, books]]),
    ...data.categories.map((row): Link[] => [[row.parent_id, categories]]),
    ...data.loans.map((row): Link[] => [
      [row.account_id, accounts],
      [row.book_id, books],
      [row.counted_category_id, categories],
      [row.interest_category_id, categories],
    ]),
    ...data.budgets.map((row): Link[] => [[row.book_id, books]]),
    ...data.saved_titles.map((row): Link[] => [
      [row.category_id, categories],
      [row.subcategory_id, categories],
    ]),
    ...data.budget_category_limits.map((row): Link[] => [
      [row.budget_id, budgets],
      [row.category_id, categories],
    ]),
  ];
  return rows.filter((links) => links.some(([id, targets]) => id !== null && !targets.has(id)))
    .length;
}
