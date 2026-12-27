import { useBooks, useTaxEnabled, useTaxFilings } from '@/db';
import type { BookId, CivilDate } from '@/domain';

import { filedBannerFor } from '../model/filed-question';

/** The filed-period banner for the form's date and Book; null while loading or with Tax off. */
export function useFiledBanner(date: CivilDate, bookId: BookId): string | null {
  const filings = useTaxFilings();
  const books = useBooks();
  const taxEnabled = useTaxEnabled();
  if (taxEnabled.data !== true || !filings.data || !books.data) return null;
  return filedBannerFor(date, bookId, { filings: filings.data, books: books.data });
}
