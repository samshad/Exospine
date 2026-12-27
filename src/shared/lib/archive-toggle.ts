import type { EditorSession } from '@/shared/hooks/use-editor-session';
import { toastIfNotKept } from '@/shared/lib/retrying-save';
import { showUndoToast } from '@/shared/lib/undo-toast';
import type { ReactNode } from 'react';
import { toast } from 'sonner';

/** One Archive from an editor: the write, its Undo, and the screen's own texts (#219). */
export interface ArchiveAction<Plan> {
  readonly write: () => Promise<Plan>;
  readonly undo: (plan: Plan) => Promise<unknown>;
  readonly doneText: (plan: Plan) => string;
  readonly failedText: string;
  readonly undoFailedText: string;
  /** Said instead when the Undo was sent but could not be checked; needed when `undo` checks its write. */
  readonly undoUncheckedText?: string;
}

/** An undoable write from an editor: an Archive, or a Delete with its own toast icon. */
export interface UndoableAction<Plan> extends Omit<ArchiveAction<Plan>, 'write'> {
  /** Resolves to null when the write changed nothing worth a toast or an Undo (the editor still closes). */
  readonly write: () => Promise<Plan | null>;
  readonly icon?: ReactNode;
  /** Returns true when it handled the error itself; otherwise the failure text shows (unless the change was kept). */
  readonly handleError?: (error: unknown) => boolean;
}

/** One Unarchive from an editor: the write and the screen's own texts (#219). */
export interface UnarchiveAction {
  readonly write: () => Promise<unknown>;
  readonly doneText: string;
  readonly failedText: string;
}

/** Runs an undoable write through the editor session: an Undo toast once saved; the failure text only when the change was not kept (ADR 0024). */
export function runUndoable<Plan>(run: EditorSession['run'], action: UndoableAction<Plan>): void {
  run(
    action.write,
    (plan) => {
      if (plan === null) return;
      showUndoToast(action.doneText(plan), {
        icon: action.icon,
        undo: () => action.undo(plan),
        failedMessage: action.undoFailedText,
        ...(action.undoUncheckedText !== undefined && {
          uncheckedMessage: action.undoUncheckedText,
        }),
      });
    },
    (error) => {
      if (action.handleError?.(error) !== true) toastIfNotKept(error, action.failedText);
    },
  );
}

/** Archives through the editor session (an undoable write without an icon). */
export const runArchive: <Plan>(run: EditorSession['run'], action: ArchiveAction<Plan>) => void =
  runUndoable;

/** A plain-toast write through the editor session: an Unarchive, or an Archive that has no Undo. */
export function runPlainToggle(run: EditorSession['run'], action: UnarchiveAction): void {
  run(
    action.write,
    () => {
      toast(action.doneText);
    },
    (error) => {
      toastIfNotKept(error, action.failedText);
    },
  );
}

/** Unarchives through the editor session: a plain toast once saved; the failure text only when not kept. */
export const runUnarchive = runPlainToggle;

/** A screen's five Archive / Unarchive texts, each made from the row's name. */
export interface ArchiveToggleTexts {
  readonly archived: (name: string) => string;
  readonly unarchived: (name: string) => string;
  readonly archiveFailed: (name: string) => string;
  readonly undoFailed: (name: string) => string;
  readonly unarchiveFailed: (name: string) => string;
}

/** The writes of an Archive / Unarchive toggle and the screen's texts. */
export interface ArchiveToggle<Row extends { readonly id: unknown }, Plan> {
  readonly texts: ArchiveToggleTexts;
  readonly archive: (row: Row) => Promise<Plan>;
  readonly undo: (plan: Plan, row: Row) => Promise<unknown>;
  /** Takes the row's id, so a screen can hand over its mutation's `mutateAsync` as is. */
  readonly unarchive: (id: Row['id']) => Promise<unknown>;
}

/**
 * The Archive / Unarchive button of a saved row: Unarchive when it is archived, else Archive.
 * The button does nothing while no row is stored.
 */
export function archiveToggler<
  Row extends { readonly id: unknown; readonly isArchived: boolean; readonly name: string },
  Plan,
>(run: EditorSession['run'], stored: Row | null, toggle: ArchiveToggle<Row, Plan>): () => void {
  return () => {
    if (stored === null) return;
    const { name } = stored;
    const { texts } = toggle;
    if (stored.isArchived) {
      runUnarchive(run, {
        write: () => toggle.unarchive(stored.id),
        doneText: texts.unarchived(name),
        failedText: texts.unarchiveFailed(name),
      });
      return;
    }
    runArchive(run, {
      write: () => toggle.archive(stored),
      undo: (plan) => toggle.undo(plan, stored),
      doneText: () => texts.archived(name),
      failedText: texts.archiveFailed(name),
      undoFailedText: texts.undoFailed(name),
    });
  };
}
