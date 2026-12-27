import type { EditorSession } from '@/shared/hooks/use-editor-session';
import {
  type CantDeleteText,
  type RowDelete,
  useRefusedDelete,
} from '@/shared/hooks/use-refused-delete';

import { type DeleteOutcome, deleteTexts, runDelete } from './delete-undo';

/** A delete write's answer where a refusal says what uses the row. */
type UsageOutcome<Usage> =
  { readonly kind: 'refused'; readonly usage: Usage } | Exclude<DeleteOutcome, { kind: 'refused' }>;

/** The part of a db mutation hook result a Delete calls. */
interface Mutate<Input, Output> {
  readonly mutateAsync: (input: Input) => Promise<Output>;
}

/**
 * How one screen deletes a saved row: its noun, the refusal text, its two db mutation hooks
 * (passed by reference) and the input each takes.
 */
export interface EditorDeleteConfig<
  Row,
  Usage,
  Outcome extends UsageOutcome<Usage>,
  DeleteInput,
  UndoInput,
> {
  /** The row's noun for the toasts, for example `book` or `tax rate`. */
  readonly noun: string;
  readonly describe: (row: Row, usage: Usage) => CantDeleteText;
  readonly useDelete: () => Mutate<DeleteInput, Outcome>;
  readonly useUndo: () => Mutate<UndoInput, unknown>;
  readonly deleteInput: (row: Row) => DeleteInput;
  readonly undoInput: (deleted: Extract<Outcome, { kind: 'deleted' }>) => UndoInput;
}

/**
 * Delete of a saved row from an editor: at once, no confirm, closes the editor, 5 second Undo. A
 * row in use opens the "Can't delete" dialog instead and the editor stays open.
 */
export function useEditorDelete<
  Row extends { isArchived: boolean },
  Usage,
  Outcome extends UsageOutcome<Usage>,
  DeleteInput,
  UndoInput,
>(
  stored: Row | null,
  run: EditorSession['run'],
  archiveInstead: () => void,
  config: EditorDeleteConfig<Row, Usage, Outcome, DeleteInput, UndoInput>,
): RowDelete {
  const { useDelete, useUndo } = config;
  const guard = useRefusedDelete<Row, Usage>(archiveInstead);
  const remove = useDelete();
  const undo = useUndo();

  return guard.rowDelete(stored, config.describe, (row) => {
    runDelete<Outcome>(run, {
      ...guard.runTexts(deleteTexts(config.noun)),
      write: () => remove.mutateAsync(config.deleteInput(row)),
      undo: (deleted) => undo.mutateAsync(config.undoInput(deleted)),
    });
  });
}
