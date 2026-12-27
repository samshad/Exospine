import { useDeleteCategory, useUndoGroup } from '@/db';
import { deleteTexts, runDelete, UNDO_UNCHECKED_TEXT } from '@/components/domain';
import { type Category, categoryCantDeleteMessage, cantDeleteTitle } from '@/domain';
import type { EditorSession } from '@/shared/hooks/use-editor-session';
import { useRowRun } from '@/shared/hooks/use-row-run';
import { goneTextFor, UndoGoneError } from '@/shared/lib/undo-gone';
import { useRef, useState } from 'react';
import { toast } from 'sonner';

import type { CategoryDeleteData } from '../model/category-delete-data';
import { deleteKindOf } from '../model/category-messages';
import { useArchiveCategoryRun } from './use-category-archive';

interface Refused {
  readonly category: Category;
  readonly message: string;
  readonly viaEditor: boolean;
}

/**
 * Container for Category / Subcategory Delete. No confirm and no "Discard changes?": the
 * write runs at once and a 5-second Undo toast follows. The editor's own Delete goes through
 * the editor session (and closes it); a Subcategory row runs the same delete through a runner
 * of its own, which only holds `rowBusy`.
 */
export function useCategoryDelete(
  stored: Category | null,
  all: readonly Category[],
  session: Pick<EditorSession, 'controls' | 'run'>,
  onMergeInto: (category: Category, run: EditorSession['run']) => void,
): CategoryDeleteData {
  const del = useDeleteCategory();
  /** What a failed Undo says, by delete: a later delete must not rename an earlier one's. */
  const undoFailedTexts = useRef(new Map<string, string>());
  // A kept Undo ends long after its toast; one that was done late stays quiet.
  const undoDelete = useUndoGroup((late) => {
    if (late.kind === 'unchecked') toast.error(UNDO_UNCHECKED_TEXT);
    else if (late.error instanceof UndoGoneError) toast.error(goneTextFor(late.error.items));
    else toast.error(undoFailedTexts.current.get(late.groupId));
  });
  const archiveRun = useArchiveCategoryRun(all);
  const [refused, setRefused] = useState<Refused | null>(null);
  const { run: rowRun, busy: rowBusy } = useRowRun();

  const deleteVia = (category: Category, viaEditor: boolean, run: EditorSession['run']) => {
    const texts = deleteTexts(deleteKindOf(category));
    runDelete(run, {
      write: () => del.mutateAsync({ category }),
      onRefused: (result) => {
        setRefused({
          category,
          viaEditor,
          message: categoryCantDeleteMessage(result.usage, result.subcategoryCount),
        });
      },
      undo: ({ groupId }) => {
        undoFailedTexts.current.set(groupId, texts.undoFailed);
        return undoDelete.mutateAsync(groupId).catch((error: unknown) => {
          if (!(error instanceof UndoGoneError)) throw error;
          toast.error(goneTextFor(error.items));
        });
      },
      doneText: () => texts.done,
      failedText: texts.failed,
      undoFailedText: texts.undoFailed,
      undoUncheckedText: UNDO_UNCHECKED_TEXT,
    });
  };

  const archiveInstead = () => {
    if (refused === null) return;
    const { category, viaEditor } = refused;
    const base = viaEditor ? session.run : rowRun;
    archiveRun(category, (write, done, failed) => {
      base(
        write,
        (plan) => {
          setRefused(null);
          done(plan);
        },
        failed,
      );
    });
  };

  const mergeInto = () => {
    if (refused === null) return;
    const { category, viaEditor } = refused;
    setRefused(null);
    onMergeInto(category, viaEditor ? session.run : rowRun);
  };

  const busy = session.controls.saving || rowBusy;
  return {
    visible: stored !== null,
    busy,
    run: () => {
      if (stored === null || rowBusy) return;
      deleteVia(stored, true, session.run);
    },
    runRow: (sub) => {
      if (busy) return;
      deleteVia(sub, false, rowRun);
    },
    dialog: {
      open: refused !== null,
      title: refused === null ? '' : cantDeleteTitle(refused.category.name),
      message: refused?.message ?? '',
      canArchiveInstead: refused !== null && !refused.category.isArchived,
      onClose: () => {
        if (!busy) setRefused(null);
      },
      onArchiveInstead: archiveInstead,
      onMergeInto: mergeInto,
    },
  };
}
