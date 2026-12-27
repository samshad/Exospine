import { useAccounts, useBooks, useCreateBook, useUpdateBook } from '@/db';
import { type Book, parseBookId } from '@/domain';
import { useEditorSession } from '@/shared/hooks/use-editor-session';
import { manageRowActions } from '@/shared/hooks/use-refused-delete';
import { foldQueryStatus } from '@/shared/lib/load-status';
import { newId } from '@/shared/lib/new-id';
import { toastIfNotKept } from '@/shared/lib/retrying-save';
import { useState } from 'react';
import { toast } from 'sonner';

import type { BookEditorData } from '../model/book-editor-data';
import {
  buildBook,
  type BookForm,
  EMPTY_FORM,
  formFromBook,
  isFormDirty,
} from '../model/book-form';
import { editorTitle, saveFailedText, SAVED_TEXT } from '../model/book-messages';
import { useBookArchive } from './use-book-archive';
import { useBookDelete } from './use-book-delete';

/** Container for the Book editor: loads Books, owns the form, saves, then closes. */
export function useBookEditor(onClose: () => void, editId?: string): BookEditorData {
  const editing = editId !== undefined;
  const parsedId = editing ? parseBookId(editId) : null;
  const books = useBooks();
  const accounts = useAccounts();
  const create = useCreateBook();
  const update = useUpdateBook();
  const [newBookId] = useState(() => parseBookId(newId()));
  const [edits, setEdits] = useState<Partial<BookForm>>({});
  const [nameError, setNameError] = useState<string | null>(null);

  const all: readonly Book[] = books.data ?? [];
  const stored =
    parsedId?.ok === true ? (all.find((book) => book.id === parsedId.value) ?? null) : null;
  // Home is not editable, so it counts as not found.
  const editable = stored !== null && !stored.isDefault ? stored : null;
  const loadFailed = editing && (parsedId?.ok !== true || (books.isSuccess && editable === null));
  const status: BookEditorData['status'] = foldQueryStatus([books, accounts]);

  const start = editable === null ? EMPTY_FORM : formFromBook(editable);
  const form: BookForm = { ...start, ...edits };
  const session = useEditorSession(onClose, isFormDirty(form, start));
  const toggleArchive = useBookArchive(editable, accounts.data ?? [], session.run);

  const del = useBookDelete(editable, session.run, toggleArchive);

  const save = () => {
    if (status !== 'ready' || session.submitting.current || !newBookId.ok) return;
    const built = buildBook(form, { books: all, stored: editable, newId: newBookId.value });
    if (!built.ok) {
      setNameError(built.nameError);
      return;
    }
    setNameError(null);
    const { book } = built;
    session.run(
      () => (editable === null ? create : update).mutateAsync(book),
      () => {
        toast(SAVED_TEXT);
      },
      (error) => {
        toastIfNotKept(error, saveFailedText(book.name));
      },
    );
  };

  return {
    title: editorTitle(editing),
    loadFailed,
    status,
    form,
    nameError,
    ...manageRowActions(editable, toggleArchive, del),
    change: (patch) => {
      setEdits((current) => ({ ...current, ...patch }));
      if ('name' in patch) setNameError(null);
    },
    save,
    ...session.controls,
  };
}
