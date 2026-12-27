import { type ArchiveToggleTexts, archiveToggler } from '@/shared/lib/archive-toggle';

import type { EditorSession } from './use-editor-session';

/** The part of a db mutation hook result an Archive toggle calls. */
interface Mutate<Input, Output> {
  readonly mutateAsync: (input: Input) => Promise<Output>;
}

/** How one screen archives a saved row: its three db mutation hooks (passed by reference) and texts. */
export interface ArchiveToggleHooks<
  Row extends { readonly id: unknown },
  Plan,
  ArchiveInput,
  UndoInput,
> {
  readonly texts: ArchiveToggleTexts;
  readonly useArchive: () => Mutate<ArchiveInput, Plan>;
  readonly useUndo: () => Mutate<UndoInput, unknown>;
  readonly useUnarchive: () => Mutate<Row['id'], unknown>;
  readonly archiveInput: (row: Row) => ArchiveInput;
  readonly undoInput: (plan: Plan, row: Row) => UndoInput;
}

/**
 * The Archive / Unarchive button of a saved row in an editor, wired to the screen's db hooks. It
 * runs through the editor session, so it shares the in-flight guard with Save. The button does
 * nothing while no row is stored.
 */
export function useArchiveToggle<
  Row extends { readonly id: unknown; readonly isArchived: boolean; readonly name: string },
  Plan,
  ArchiveInput,
  UndoInput,
>(
  stored: Row | null,
  run: EditorSession['run'],
  config: ArchiveToggleHooks<Row, Plan, ArchiveInput, UndoInput>,
): () => void {
  const { useArchive, useUndo, useUnarchive } = config;
  const archive = useArchive();
  const undo = useUndo();
  const unarchive = useUnarchive();

  return archiveToggler(run, stored, {
    texts: config.texts,
    unarchive: unarchive.mutateAsync,
    archive: (row) => archive.mutateAsync(config.archiveInput(row)),
    undo: (plan, row) => undo.mutateAsync(config.undoInput(plan, row)),
  });
}
