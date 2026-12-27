import { type Book, type BookId, newBusinessBook, validateBook } from '@/domain';

import { clashText, meansHomeText, NAME_ERROR } from './book-messages';

export interface BookForm {
  readonly name: string;
  readonly colour: number | null;
}

export const EMPTY_FORM: BookForm = { name: '', colour: null };

export function formFromBook(book: Book): BookForm {
  return { name: book.name, colour: book.colour };
}

export function isFormDirty(form: BookForm, initial: BookForm): boolean {
  return form.name !== initial.name || form.colour !== initial.colour;
}

export type BuiltBook = { ok: true; book: Book } | { ok: false; nameError: string };

/** Checks the form; a stored Book keeps everything but its name and colour. */
export function buildBook(
  form: BookForm,
  context: { books: readonly Book[]; stored: Book | null; newId: BookId },
): BuiltBook {
  const { books, stored } = context;
  const checked = validateBook(form, books, stored?.id ?? null);
  if (!checked.ok) {
    const typed = form.name.trim();
    if (checked.error.includes('name-taken')) return { ok: false, nameError: clashText(typed) };
    if (checked.error.includes('name-means-home')) {
      return { ok: false, nameError: meansHomeText(typed) };
    }
    return { ok: false, nameError: NAME_ERROR };
  }
  const { name, colour } = checked.value;
  if (stored !== null) return { ok: true, book: { ...stored, name, colour } };
  return { ok: true, book: newBusinessBook({ id: context.newId, name, colour }, books) };
}
