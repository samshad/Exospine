import { type Book, type BookId, type BookScope, bookOrHome, isInBookScope } from '@/domain';
import { SAVED_TEXT } from '@/shared/lib/common-texts';

/** "Saved." when the Entry's Book is in the viewed scope, else "Saved in [Book]". */
export function entrySavedText(bookId: BookId, scope: BookScope, books: readonly Book[]): string {
  if (isInBookScope(bookId, scope)) return SAVED_TEXT;
  const name = books.find((book) => book.id === bookOrHome(bookId))?.name;
  return name === undefined ? SAVED_TEXT : `Saved in ${name}`;
}

/** "Saved." when either half is in the viewed scope, else "Saved in [From Book]" (owner decision B18). */
export function transferSavedText(
  fromBook: BookId,
  toBook: BookId,
  scope: BookScope,
  books: readonly Book[],
): string {
  if (isInBookScope(fromBook, scope) || isInBookScope(toBook, scope)) return SAVED_TEXT;
  return entrySavedText(fromBook, scope, books);
}
