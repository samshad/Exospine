import { useEditorDelete } from '@/components/domain';
import { useDeleteBook, useUndoDeleteBook } from '@/db';
import { type Book, bookCantDeleteMessage, type BookUsage, cantDeleteTitle } from '@/domain';
import type { EditorSession } from '@/shared/hooks/use-editor-session';

/**
 * Delete of a saved Business Book: at once, no confirm, closes the editor, 5 second Undo.
 * A Book in use opens the "Can't delete" dialog instead and the editor stays open.
 */
export function useBookDelete(
  stored: Book | null,
  run: EditorSession['run'],
  archiveInstead: () => void,
) {
  return useEditorDelete(stored, run, archiveInstead, {
    noun: 'book',
    describe: (book, usage: BookUsage) => ({
      title: cantDeleteTitle(book.name),
      message: bookCantDeleteMessage(usage),
    }),
    useDelete: useDeleteBook,
    useUndo: useUndoDeleteBook,
    deleteInput: (book) => ({ book }),
    undoInput: ({ itemId, clearedAccountIds }) => ({ itemId, clearedAccountIds }),
  });
}
