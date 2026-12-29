import { err, ok, type Result } from '../result';

/** Branded Book id; only the fixed Home id or stored ids are ever used. */
export type BookId = string & { readonly __brand: 'BookId' };

/** Non-empty, no leading or trailing spaces; the only way to make a BookId from text. */
export function parseBookId(raw: string): Result<BookId, 'invalid-book-id'> {
  if (raw === '' || raw !== raw.trim()) return err('invalid-book-id');
  return ok(raw as BookId);
}

/** Home always exists and has this fixed id. */
export const HOME_BOOK_ID = 'home' as BookId;

export const BOOK_KINDS = ['personal', 'business', 'unknown'] as const;
export type BookKind = (typeof BOOK_KINDS)[number];

export interface Book {
  readonly id: BookId;
  readonly name: string;
  readonly kind: BookKind;
  readonly colour: number | null;
  readonly icon: string | null;
  readonly sortOrder: number;
  readonly isDefault: boolean;
  readonly isArchived: boolean;
}

/** Maps a Book id to its kind; null when the Book is unknown (twin of `kindOf` for Categories). */
export function bookKindOf(books: readonly Book[]): (bookId: BookId) => BookKind | null {
  const kinds = new Map<BookId, BookKind>(books.map((b) => [b.id, b.kind]));
  return (bookId) => kinds.get(bookId) ?? null;
}

/** Anything without a Book reads as Home. */
export function bookOrHome(id: BookId | null | undefined): BookId {
  return id ?? HOME_BOOK_ID;
}

export function isActiveBook(book: Book | undefined): boolean {
  return book !== undefined && !book.isArchived;
}

/**
 * An archived Book takes nothing new (02 §4.4 rule 3): true when the Book is archived and is not
 * the one the saved row already has (null for a new row). An unknown Book is the caller's to check.
 */
export function isBookRefused(
  bookId: BookId,
  books: readonly Book[],
  storedBookId: BookId | null,
): boolean {
  return bookId !== storedBookId && books.some((book) => book.id === bookId && book.isArchived);
}

/** The text beside a Book that `isBookRefused` refuses. */
export const BOOK_REFUSED_TEXT = 'This Book is archived. Choose another.';
/** What a Book picker shows before a Book is chosen. */
export const BOOK_PLACEHOLDER = 'Choose a book';

/** New Entry Book: Account default if active, else viewed Book if active, else Home. */
export function bookForNewEntry(input: {
  accountDefaultBook: Book | undefined;
  viewedBook: Book | undefined;
}): BookId {
  if (input.accountDefaultBook && isActiveBook(input.accountDefaultBook)) {
    return input.accountDefaultBook.id;
  }
  if (input.viewedBook && isActiveBook(input.viewedBook)) return input.viewedBook.id;
  return HOME_BOOK_ID;
}

/** `bookForNewEntry` for a new Entry on `account`, finding the Account's default Book in `books`. */
export function newEntryBook(
  account: { readonly defaultBookId: BookId | null } | undefined,
  books: readonly Book[],
  viewedBook: Book | undefined,
): BookId {
  const accountDefaultBook = books.find((book) => book.id === account?.defaultBookId);
  return bookForNewEntry({ accountDefaultBook, viewedBook });
}
