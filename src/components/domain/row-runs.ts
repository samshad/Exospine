import type { EditorSession } from '@/shared/hooks/use-editor-session';
import { useRowRun } from '@/shared/hooks/use-row-run';
import { runArchive, runUnarchive } from '@/shared/lib/archive-toggle';
import type { RowActions } from '@/shared/lib/row-actions';

import { type DeleteOutcome, runDelete } from './delete-undo';
import { heldRows } from './held-rows';

/** The thing a run acts on: its id and the name the toasts show. */
export interface RunRef<Id extends string> {
  readonly id: Id;
  readonly name: string;
}

/** The writes and toast texts of one kind of item (a Budget, a Goal), for {@link rowRuns}. */
export interface RowRunsConfig<Id extends string, Outcome extends DeleteOutcome> extends NameTexts {
  readonly archive: (id: Id) => Promise<unknown>;
  readonly unarchive: (id: Id) => Promise<unknown>;
  readonly remove: (id: Id) => Promise<Outcome>;
  readonly undoDelete: (deleted: Extract<Outcome, { kind: 'deleted' }>) => Promise<unknown>;
  readonly undoDeleteFailedText: string;
}

/** The toast texts built with an item's name. */
type NameTexts = Readonly<
  Record<
    | 'archivedText'
    | 'archiveFailedText'
    | 'undoArchiveFailedText'
    | 'unarchivedText'
    | 'unarchiveFailedText'
    | 'deletedText'
    | 'deleteFailedText',
    (name: string) => string
  >
>;

/**
 * The Archive, Unarchive and Delete runs with their Undo toasts, once for an editor and its Manage
 * rows. A Delete also holds its row in `heldRows` until it is settled, so the caller does not.
 */
export function rowRuns<Id extends string, Outcome extends DeleteOutcome>(
  config: RowRunsConfig<Id, Outcome>,
) {
  const named =
    (act: (run: EditorSession['run'], id: Id, name: string) => void) =>
    (run: EditorSession['run'], { id, name }: RunRef<Id>) => {
      act(run, id, name);
    };
  return {
    archive: named((run, id, name) => {
      runArchive(run, {
        write: () => config.archive(id),
        undo: () => config.unarchive(id),
        doneText: () => config.archivedText(name),
        failedText: config.archiveFailedText(name),
        undoFailedText: config.undoArchiveFailedText(name),
      });
    }),
    unarchive: named((run, id, name) => {
      runUnarchive(run, {
        write: () => config.unarchive(id),
        doneText: config.unarchivedText(name),
        failedText: config.unarchiveFailedText(name),
      });
    }),
    remove: named((run, id, name) => {
      runDelete(run, {
        write: () => heldRows.hold([id], config.remove(id)),
        onRefused: () => undefined,
        undo: config.undoDelete,
        doneText: () => config.deletedText(name),
        failedText: config.deleteFailedText(name),
        undoFailedText: config.undoDeleteFailedText,
      });
    }),
  };
}

/**
 * Archive, Unarchive and Delete from a Manage row. Each acts at once with its Undo toast and runs
 * through the shared row runner, so a second action waits while one is in flight.
 */
export function useRowActions<Item extends RunRef<string>>(runs: {
  archive: (run: EditorSession['run'], item: Item) => void;
  unarchive: (run: EditorSession['run'], item: Item) => void;
  remove: (run: EditorSession['run'], item: Item) => void;
}): RowActions<Item> {
  const { run, busy } = useRowRun();
  return {
    busy,
    archive: (item: Item) => {
      if (!busy) runs.archive(run, item);
    },
    unarchive: (item: Item) => {
      if (!busy) runs.unarchive(run, item);
    },
    remove: (item: Item) => {
      if (!busy) runs.remove(run, item);
    },
  };
}
