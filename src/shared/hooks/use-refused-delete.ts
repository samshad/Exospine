import { type ArchiveInsteadDialogData, archiveInsteadDialog } from '@/shared/lib/archive-instead';
import { useState } from 'react';

/** What a "Can't delete" dialog says about one refused row. */
export interface CantDeleteText {
  readonly title: string;
  readonly message: string;
}

/** The toast texts of a delete (`deleteTexts(noun)`). */
export interface DeleteToastTexts {
  readonly done: string;
  readonly failed: string;
  readonly undoFailed: string;
}

/** What a manage-row delete hook hands its editor: the Delete button and the "Can't delete" dialog. */
export interface RowDelete {
  readonly run: () => void;
  readonly cantDelete: ArchiveInsteadDialogData;
}

/** The refused-delete state of an editor: what refused it, and the "Can't delete" dialog data. */
export interface RefusedDelete<Row extends { isArchived: boolean }, Usage> {
  /** The refusal and the three toast texts of a delete run: spread into its action. */
  readonly runTexts: (texts: DeleteToastTexts) => {
    readonly onRefused: (refused: { readonly usage: Usage }) => void;
    readonly doneText: () => string;
    readonly failedText: string;
    readonly undoFailedText: string;
  };
  /**
   * The Delete button (`start` runs while a row is stored) and the dialog data, which is closed
   * while nothing is refused or no row is stored.
   */
  readonly rowDelete: (
    stored: Row | null,
    describe: (stored: Row, usage: Usage) => CantDeleteText,
    start: (stored: Row) => void,
  ) => RowDelete;
}

/**
 * Holds the usage that refused a Delete and builds the "Can't delete" dialog from it. "Archive
 * instead" is offered only while the row is live; closing the dialog clears the refusal.
 */
export function useRefusedDelete<Row extends { isArchived: boolean }, Usage>(
  archiveInstead: () => void,
): RefusedDelete<Row, Usage> {
  const [refused, setRefused] = useState<Usage | null>(null);
  const close = () => {
    setRefused(null);
  };
  return {
    runTexts: (texts) => ({
      onRefused: ({ usage }) => {
        setRefused(usage);
      },
      doneText: () => texts.done,
      failedText: texts.failed,
      undoFailedText: texts.undoFailed,
    }),
    rowDelete: (stored, describe, start) => ({
      run: () => {
        if (stored !== null) start(stored);
      },
      cantDelete: archiveInsteadDialog(
        refused === null || stored === null
          ? null
          : { ...describe(stored, refused), canArchiveInstead: !stored.isArchived },
        close,
        archiveInstead,
      ),
    }),
  };
}

/** The Archive / Delete fields every manage-row editor hands its view (a Book, a Tax Rate). */
export function manageRowActions(
  stored: { readonly isArchived: boolean } | null,
  toggleArchive: () => void,
  del: RowDelete,
) {
  return {
    archive: {
      visible: stored !== null,
      isArchived: stored?.isArchived ?? false,
      run: toggleArchive,
    },
    remove: { visible: stored !== null, run: del.run },
    cantDelete: del.cantDelete,
  };
}
