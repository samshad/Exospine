import {
  type Book,
  type BookId,
  type Category,
  type CivilDate,
  type Entry,
  type EntryId,
  type FiledVerb,
  filedBanner,
  filedQuestion,
  filingCovers,
  type GuardedEntry,
  taxBookIds,
  type TaxFiling,
  touchedFilings,
} from '@/domain';

import type { SectionQuestion } from './sections/section-model';

/** The Entries a write starts from and the ones it leaves, as the filed-return guard reads them. */
export interface FiledRows {
  readonly before: readonly GuardedEntry[];
  readonly after: readonly GuardedEntry[];
}

export interface FiledContext {
  readonly filings: readonly TaxFiling[];
  readonly books: readonly Book[];
  readonly categories: readonly Category[];
  /** The stored financed starts (ADR 0056); only a Delete reads them. */
  readonly financed?: ReadonlySet<EntryId>;
}

/** A Save writes the built Entry and the next occurrence made with it; a new Entry has no before. */
export const filedRowsOfSave = (
  stored: Entry | null,
  entry: Entry,
  next: readonly Entry[],
): FiledRows => ({ before: stored === null ? [] : [stored], after: [entry, ...next] });

/** The editor's question before a write that changes a filed return; null when it changes none. */
export function filedSectionQuestion(
  verb: FiledVerb,
  rows: FiledRows,
  { filings, books, categories, financed }: FiledContext,
): SectionQuestion<true> | null {
  const touch = touchedFilings({
    ...rows,
    filings,
    books,
    categories,
    ...(verb === 'delete' && financed && { financed: { before: financed, after: new Set() } }),
  });
  if (touch === null) return null;
  // The editor is about one Entry, so it names every period and says "that return".
  const { title, text, confirm, cancel } = filedQuestion(verb, touch, { total: 1, books });
  return {
    title,
    text,
    choices: [
      { kind: 'back', label: cancel },
      { kind: 'answer', label: confirm, answer: true },
    ],
    safe: 0,
  };
}

/** The banner for a form dated in a filed period of a Business Book, else null. */
export function filedBannerFor(
  date: CivilDate,
  bookId: BookId,
  { filings, books }: Pick<FiledContext, 'filings' | 'books'>,
): string | null {
  if (!taxBookIds('business', books).includes(bookId)) return null;
  const filed = filings.filter((filing) => filingCovers(filing, date, bookId));
  return filed.length === 0 ? null : filedBanner(filed, books);
}
