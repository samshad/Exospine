import { deleteTexts, runDelete } from '@/components/domain';
import {
  useDeleteSavedReport,
  useRenameSavedReport,
  useUndoDeleteSavedReport,
  useUpdateSavedReport,
} from '@/db';
import { type CustomReportState, hasTaxSettings, type SavedReport } from '@/domain';
import { useRowRun } from '@/shared/hooks/use-row-run';
import { movedToBinText, saveFailedText } from '@/shared/lib/manage-row-texts';
import { isRetryingSave, toastIfNotKept } from '@/shared/lib/retrying-save';
import { useRef, useState } from 'react';
import { useNavigate } from 'react-router';
import { toast } from 'sonner';

import type { SaveAction, SavedActions, SaveReportData } from '../model/custom-report-data';
import {
  clashText,
  periodLineText,
  RENAME_DIALOG_TITLE,
  updatedText,
} from '../model/custom-report-texts';
import { REPORTS_PATH } from '../model/report-texts';
import { useTurnOnTax } from './use-turn-on-tax';

/** The Rename dialog while it is open: the typed name and what the last try said. */
interface RenameOpen {
  readonly name: string;
  readonly taken: string | null;
  readonly saving: boolean;
}

/**
 * A Saved Report's actions (rule 11): Save Changes, Save as new… (`asNew`, the Save dialog, empty),
 * Revert, Rename (the same dialog, filled) and Delete (at once, to the hub, with Undo). A failed write
 * toasts `saveFailedText` and changes nothing. `current` is the report as it is now, edits included.
 * Null for an unsaved report (`report` undefined).
 */
export function useSavedReportActions(
  report: SavedReport | undefined,
  current: CustomReportState,
  edited: boolean,
  onRevert: () => void,
  onSaved: (state: CustomReportState) => void,
  asNew: SaveAction,
  taxOn: boolean,
): SavedActions | null {
  const update = useUpdateSavedReport();
  const rename = useRenameSavedReport();
  const turnOnTax = useTurnOnTax();
  const del = useDeleteSavedReport();
  const undoDelete = useUndoDeleteSavedReport();
  const navigate = useNavigate();
  const { run, busy } = useRowRun();
  const [renaming, setRenaming] = useState<RenameOpen | null>(null);
  const [writing, setWriting] = useState(false);
  // Counts the presses of Save Changes: a later press replaces a kept earlier one.
  const lastTry = useRef(0);
  if (report === undefined) return null;

  const saveChanges = async () => {
    if (writing) return;
    setWriting(true);
    lastTry.current += 1;
    const thisTry = lastTry.current;
    try {
      await update.mutateAsync({ id: report.id, state: current });
      onSaved(current);
      toast(updatedText(report.name));
    } catch (error) {
      toastIfNotKept(error, saveFailedText(report.name));
      if (!isRetryingSave(error)) return;
      // Stored later all the same: the next edits start from it, or Back would drop them.
      void error.settled.then((saved) => {
        if (saved && lastTry.current === thisTry) onSaved(current);
      });
    } finally {
      setWriting(false);
    }
  };

  const saveRename = async () => {
    const name = renaming?.name.trim() ?? '';
    if (renaming?.saving !== false || name === '') return;
    const patch = (next: Partial<RenameOpen>) => {
      setRenaming({ ...renaming, ...next });
    };
    patch({ saving: true });
    let outcome;
    try {
      outcome = await rename.mutateAsync({ id: report.id, name });
    } catch (error) {
      toastIfNotKept(error, saveFailedText(name));
      patch({ saving: false });
      return;
    }
    if (outcome.kind === 'renamed') {
      toast(updatedText(name));
      setRenaming(null);
    } else {
      patch({ saving: false, taken: name });
    }
  };

  const remove = () => {
    const texts = deleteTexts('saved report');
    // The page goes to the hub once the report is in Recently Deleted (D32).
    const goToHub: typeof run = (write, done, failed) => {
      run(
        write,
        (plan) => {
          done(plan);
          void navigate(REPORTS_PATH, { replace: true });
        },
        failed,
      );
    };
    runDelete(goToHub, {
      write: () => del.mutateAsync({ savedReportId: report.id }),
      onRefused: () => undefined,
      undo: ({ itemId }) => undoDelete.mutateAsync({ itemId }),
      doneText: () => movedToBinText(report.name),
      failedText: texts.failed,
      undoFailedText: texts.undoFailed,
    });
  };

  const renameDialog: SaveReportData | null =
    renaming === null
      ? null
      : {
          title: RENAME_DIALOG_TITLE,
          line: periodLineText(report.state.filter.period),
          saving: renaming.saving,
          error: renaming.taken === null ? null : clashText(renaming.taken),
          name: renaming.name,
          onName: (name) => {
            setRenaming({ ...renaming, name, taken: null });
          },
          onSave: () => void saveRename(),
          onCancel: () => {
            setRenaming(null);
          },
        };

  return {
    edited,
    busy: busy || writing,
    onSaveChanges: () => {
      void saveChanges();
    },
    onSaveAsNew: asNew.onOpen,
    onRevert,
    onRename: () => {
      setRenaming({ name: report.name, taken: null, saving: false });
    },
    onDelete: remove,
    taxNote: taxOn || !hasTaxSettings(report.state) ? null : { onTurnOn: turnOnTax },
    dialog: renameDialog ?? asNew.dialog,
  };
}
