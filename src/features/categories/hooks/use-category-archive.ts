import { useArchiveCategory, useUndoArchiveCategory, useUnarchiveCategory } from '@/db';
import type { Category } from '@/domain';
import type { EditorSession } from '@/shared/hooks/use-editor-session';
import { runArchive, runUnarchive } from '@/shared/lib/archive-toggle';

import type { CategoryEditorData } from '../model/category-editor-data';
import {
  archivedText,
  archiveFailedText,
  undoFailedText,
  unarchiveFailedText,
  unarchivedText,
} from '../model/category-messages';

/** Archive of any Category (or Subcategory) through a runner: the editor session's, or a row's. */
export function useArchiveCategoryRun(all: readonly Category[]) {
  const archive = useArchiveCategory();
  const undo = useUndoArchiveCategory();
  return (category: Category, run: EditorSession['run']) => {
    runArchive(run, {
      write: () => archive.mutateAsync({ category, categories: all }),
      undo: (plan) => undo.mutateAsync(plan),
      doneText: (plan) => archivedText(category.name, plan.subcategoryIds.length),
      failedText: archiveFailedText(category.name),
      undoFailedText: undoFailedText(category.name),
    });
  };
}

/**
 * Container for the Archive / Unarchive actions of a saved Category. They act at once
 * and close the editor, running through the editor session so they never overlap Save
 * and the editor cannot close mid-write.
 */
export function useCategoryArchive(
  stored: Category | null,
  all: readonly Category[],
  session: Pick<EditorSession, 'controls' | 'run'>,
): CategoryEditorData['archive'] {
  const archiveRun = useArchiveCategoryRun(all);
  const unarchive = useUnarchiveCategory();

  return {
    isArchived: stored?.isArchived ?? false,
    busy: session.controls.saving,
    archive: () => {
      if (stored === null) return;
      archiveRun(stored, session.run);
    },
    unarchive: () => {
      if (stored === null) return;
      runUnarchive(session.run, {
        write: () => unarchive.mutateAsync({ category: stored, categories: all }),
        doneText: unarchivedText(stored.name),
        failedText: unarchiveFailedText(stored.name),
      });
    },
  };
}
