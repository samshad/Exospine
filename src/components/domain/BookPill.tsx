import { hasActiveBusinessBook, type Book, type BookId } from '@/domain';

import { Badge } from '../ui/badge';

interface BookPillProps {
  bookId: BookId;
  books: readonly Book[];
}

/** The Book's name as a pill; nothing at all until a Business Book is active. */
export function BookPill({ bookId, books }: BookPillProps) {
  if (!hasActiveBusinessBook(books)) return null;
  const book = books.find((b) => b.id === bookId);
  if (book === undefined) return null;
  return (
    <Badge
      variant="secondary"
      className="max-w-full min-w-0 shrink rounded-lg wrap-anywhere whitespace-normal"
    >
      {book.name}
    </Badge>
  );
}
