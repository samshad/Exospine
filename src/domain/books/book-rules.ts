import { isOpaqueArgb } from '../accounts/account-colours';
import { findNameClash, nameKey } from '../name-key';
import { err, ok, type Result } from '../result';
import type { Book, BookId } from './book';

export interface BookDraft {
  readonly name: string;
  readonly colour: number | null;
}

export type BookProblem = 'name-required' | 'name-taken' | 'name-means-home' | 'colour-invalid';

/** A CSV import reads this Book name as Home (its `nameKey`), so no Business Book may take it. */
export const HOME_ALIAS = 'personal';

/** The Book that already has this name (Home and archived included), or null. */
export function findBookNameClash(
  name: string,
  books: readonly Book[],
  editingId: BookId | null,
): Book | null {
  return findNameClash(name, books, editingId);
}

/**
 * Name is trimmed; it must differ from every other Book, Home and archived included, and may not
 * mean Home. A Book that already has such a name keeps it.
 */
export function validateBook(
  draft: BookDraft,
  books: readonly Book[],
  editingId: BookId | null,
): Result<BookDraft, BookProblem[]> {
  const name = draft.name.trim();
  const problems: BookProblem[] = [];
  if (name === '') problems.push('name-required');
  else if (findBookNameClash(name, books, editingId) !== null) {
    problems.push('name-taken');
  } else if (nameKey(name) === HOME_ALIAS) {
    const stored = books.find((book) => book.id === editingId);
    if (stored === undefined || nameKey(stored.name) !== HOME_ALIAS) {
      problems.push('name-means-home');
    }
  }
  if (draft.colour !== null && !isOpaqueArgb(draft.colour)) problems.push('colour-invalid');
  if (problems.length > 0) return err(problems);
  return ok({ name, colour: draft.colour });
}

/** A new Business Book that sorts after every existing Book. */
export function newBusinessBook(
  input: { readonly id: BookId; readonly name: string; readonly colour: number | null },
  books: readonly Book[],
): Book {
  const highest = books.reduce((max, b) => Math.max(max, b.sortOrder), -1);
  return {
    id: input.id,
    name: input.name,
    kind: 'business',
    colour: input.colour,
    icon: null,
    sortOrder: highest + 1,
    isDefault: false,
    isArchived: false,
  };
}
