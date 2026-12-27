import type { Account } from '../accounts/account';
import { isOnClosedAccount } from '../accounts/account-guards';
import type { Book } from '../books/book';
import type { Category, CategoryId } from '../categories/category';
import type { Entry } from '../entries/entry';
import { isLoanKind } from '../entries/entry-facts';
import { mayHaveSchedule } from '../entries/entry-kind-rules';

export type ResolutionBlock =
  | 'account-closed'
  | 'balance-correction'
  | 'tax-payment'
  | 'book-archived'
  | 'loan-row'
  | 'category-archived'
  | 'subcategory-archived';

export interface ResolutionBlockContext {
  readonly accounts: readonly Account[];
  readonly books: readonly Book[];
  readonly categories: readonly Category[];
}

function categoryArchived(id: CategoryId | null, categories: readonly Category[]): boolean {
  if (id === null) return false;
  return categories.find((category) => category.id === id)?.isArchived === true;
}

/**
 * Why a waiting row (one Entry or both Transfer halves) cannot be paid or skipped: a Closed
 * Account, a kind that may not have a schedule (a Balance Correction, a tax payment or refund, or a
 * loan principal or forgiveness row, ADR 0014), an archived Book,
 * Category or Subcategory, checked in that order over every half (02 §4.10.6). Null when nothing
 * blocks it. A missing record counts as not archived.
 */
export function resolutionBlock(
  rows: readonly Entry[],
  ctx: ResolutionBlockContext,
): ResolutionBlock | null {
  if (rows.some((row) => isOnClosedAccount(row, ctx.accounts))) return 'account-closed';
  const never = rows.find((row) => !mayHaveSchedule(row.kind));
  if (never !== undefined) {
    if (isLoanKind(never.kind)) return 'loan-row';
    return never.kind === 'tax-settlement' ? 'tax-payment' : 'balance-correction';
  }
  const bookArchived = rows.some(
    (row) => ctx.books.find((book) => book.id === row.bookId)?.isArchived === true,
  );
  if (bookArchived) return 'book-archived';
  if (rows.some((row) => categoryArchived(row.categoryId, ctx.categories))) {
    return 'category-archived';
  }
  if (rows.some((row) => categoryArchived(row.subcategoryId, ctx.categories))) {
    return 'subcategory-archived';
  }
  return null;
}
