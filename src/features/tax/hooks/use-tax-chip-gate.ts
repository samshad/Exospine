import { useBooks, useTaxEnabled } from '@/db';
import { type BookScope, hasActiveBusinessBook, taxBookPick } from '@/domain';
import { readLookup } from '@/shared/lib/load-status';

/**
 * The Books and the pick a Tax Chip can be about; null while there can be none: the Books unread or
 * failed (Overview says that itself), no active business Book, or Home in view.
 */
export function useTaxChipBook(scope: BookScope) {
  const { data: books, isError } = useBooks();
  if (books === undefined || isError || !hasActiveBusinessBook(books)) return null;
  const pick = taxBookPick(scope, books);
  return pick === 'home' ? null : { books, pick };
}

/** Whether the Tax switch is on, once read. */
export const useTaxChipSwitch = () => readLookup(useTaxEnabled());
