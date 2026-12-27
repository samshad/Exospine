import { useArchiveBook, useUnarchiveBook, useUndoArchiveBook } from '@/db';
import type { Account, Book } from '@/domain';
import { useArchiveToggle } from '@/shared/hooks/use-archive-toggle';
import type { EditorSession } from '@/shared/hooks/use-editor-session';
import type { ArchiveToggleTexts } from '@/shared/lib/archive-toggle';

import {
  archivedText,
  archiveFailedText,
  undoFailedText,
  unarchiveFailedText,
  unarchivedText,
} from '../model/book-messages';

const TEXTS: ArchiveToggleTexts = {
  archived: archivedText,
  unarchived: unarchivedText,
  archiveFailed: archiveFailedText,
  undoFailed: undoFailedText,
  unarchiveFailed: unarchiveFailedText,
};

/**
 * Archive / Unarchive of a saved Business Book. They act at once and close the editor.
 * They run through the editor session, so they share its in-flight guard with Save and
 * the editor cannot close mid-write.
 */
export function useBookArchive(
  stored: Book | null,
  accounts: readonly Account[],
  run: EditorSession['run'],
): () => void {
  return useArchiveToggle(stored, run, {
    texts: TEXTS,
    useArchive: useArchiveBook,
    useUndo: useUndoArchiveBook,
    useUnarchive: useUnarchiveBook,
    archiveInput: (book) => ({ book, accounts }),
    undoInput: ({ clearedAccountIds }, book) => ({ bookId: book.id, clearedAccountIds }),
  });
}
