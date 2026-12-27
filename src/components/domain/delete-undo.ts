import { Trash2Icon } from 'lucide-react';
import { createElement } from 'react';

import type { EditorSession } from '@/shared/hooks/use-editor-session';
import { type ArchiveAction, runUndoable } from '@/shared/lib/archive-toggle';
import { MERGE_INTO_LABEL } from '@/shared/lib/merge-texts';
import { refusable } from '@/shared/lib/refusable';

import type { DeleteDialogAction } from './DeleteDialog';

/** The icon of every "deleted" Undo toast (Account, Book, Category). */
export const DELETE_UNDO_ICON = createElement(Trash2Icon, { className: 'size-4' });

/** The Undo was sent, but reading back whether it was saved kept failing. */
export const UNDO_UNCHECKED_TEXT =
  'Could not check whether this was undone. Look in Recently Deleted before you try again.';

/** The toast texts of a delete that has an Undo, for a noun such as `account` or `subcategory`. */
export function deleteTexts(noun: string) {
  return {
    done: `${noun.charAt(0).toUpperCase()}${noun.slice(1)} deleted`,
    failed: `Could not delete ${noun}`,
    undoFailed: `Couldn't undo. The ${noun} is in Recently Deleted.`,
  };
}

export const ARCHIVE_INSTEAD_LABEL = 'Archive instead';

/**
 * The "Can't delete" dialog's ways forward for a Book or Category: "Archive instead" only while
 * it is live, then "Merge into…" when the caller offers it (live or archived).
 */
export function archiveInsteadActions(
  canArchive: boolean,
  onArchive: () => void,
  onMergeInto?: () => void,
): DeleteDialogAction[] {
  const actions: DeleteDialogAction[] = [];
  if (canArchive) {
    actions.push({
      key: 'archive',
      label: ARCHIVE_INSTEAD_LABEL,
      variant: 'default',
      onSelect: onArchive,
    });
  }
  if (onMergeInto) {
    actions.push({
      key: 'merge',
      label: MERGE_INTO_LABEL,
      variant: 'outline',
      onSelect: onMergeInto,
    });
  }
  return actions;
}

/**
 * What a delete write answers: refused (with why), deleted (with what its Undo needs), or gone
 * (the row was already deleted, for example in another tab: nothing was written, so there is no
 * Undo to offer).
 */
export type DeleteOutcome =
  { readonly kind: 'refused' } | { readonly kind: 'deleted' } | { readonly kind: 'gone' };

/** One Delete from an editor: an {@link ArchiveAction} whose write may also be refused. */
export interface DeleteRun<Outcome extends DeleteOutcome> extends Omit<
  ArchiveAction<Extract<Outcome, { kind: 'deleted' }>>,
  'write'
> {
  readonly write: () => Promise<Outcome>;
  /** A refused delete: the editor stays open and the screen shows why. */
  readonly onRefused: (refused: Extract<Outcome, { kind: 'refused' }>) => void;
}

/**
 * Deletes through the editor session: at once, with the trash-icon Undo toast; a refusal goes
 * to `onRefused`; a row that was already gone closes the editor quietly (no toast).
 */
export function runDelete<Outcome extends DeleteOutcome>(
  run: EditorSession['run'],
  action: DeleteRun<Outcome>,
): void {
  const { refuse, refusedBy } = refusable<Extract<Outcome, { kind: 'refused' }>>();
  runUndoable<Extract<Outcome, { kind: 'deleted' }>>(run, {
    ...action,
    icon: DELETE_UNDO_ICON,
    write: async () => {
      const outcome = await action.write();
      if (isKind(outcome, 'refused')) refuse(outcome);
      return isKind(outcome, 'deleted') ? outcome : null;
    },
    handleError: (error) => {
      const refusal = refusedBy(error);
      if (refusal === null) return false;
      action.onRefused(refusal.refused);
      return true;
    },
  });
}

function isKind<Outcome extends DeleteOutcome, Kind extends DeleteOutcome['kind']>(
  outcome: Outcome,
  kind: Kind,
): outcome is Extract<Outcome, { kind: Kind }> {
  return outcome.kind === kind;
}
