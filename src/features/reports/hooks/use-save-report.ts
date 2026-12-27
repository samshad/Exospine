import { useCreateSavedReport } from '@/db';
import { type CustomReportState, type SavedReportId, SAVED_REPORTS_MAX } from '@/domain';
import { saveFailedText } from '@/shared/lib/manage-row-texts';
import { savedReportsFullText } from '@/shared/lib/name-texts';
import { toastIfNotKept } from '@/shared/lib/retrying-save';
import { guardSecondPress } from '@/shared/lib/second-press';
import { useState } from 'react';
import { useNavigate } from 'react-router';
import { toast } from 'sonner';

import type { SaveAction } from '../model/custom-report-data';
import {
  clashText,
  periodLineText,
  SAVE_DIALOG_TITLE,
  savedReportPath,
  savedReportToastText,
} from '../model/custom-report-texts';
import { newSavedReportId } from './new-saved-report-id';

/** What the dialog keeps from the moment it opened: the report to save, so a later edit cannot slip in. */
interface Open {
  /** The id of the one report this dialog makes, however often Save is pressed. */
  readonly id: SavedReportId;
  readonly state: CustomReportState;
  readonly name: string;
  readonly taken: string | null;
  readonly saving: boolean;
}

/**
 * "Save Report": the dialog's state and the write (rule 8). The report and its period line are frozen
 * at open. A taken name shows under the field; the full list and a failed write toast and keep the
 * dialog open. Success toasts, closes and replaces the page with the Saved Report's address.
 */
export function useSaveReport(current: CustomReportState): SaveAction {
  const create = useCreateSavedReport();
  const navigate = useNavigate();
  const [open, setOpen] = useState<Open | null>(null);

  const save = async () => {
    if (open === null || open.saving) return;
    const name = open.name.trim();
    if (name === '') return;
    setOpen({ ...open, saving: true });
    try {
      const result = await create.mutateAsync({ id: open.id, name, state: open.state });
      if (result.kind === 'created') {
        toast(savedReportToastText(name));
        setOpen(null);
        guardSecondPress();
        void navigate(savedReportPath(result.id), { replace: true });
        return;
      }
      if (result.kind === 'full') toast.error(savedReportsFullText(SAVED_REPORTS_MAX));
      setOpen({ ...open, saving: false, taken: result.kind === 'name-taken' ? name : null });
    } catch (error) {
      toastIfNotKept(error, saveFailedText(name));
      setOpen({ ...open, saving: false });
    }
  };

  return {
    onOpen: () => {
      setOpen({ id: newSavedReportId(), state: current, name: '', taken: null, saving: false });
    },
    dialog:
      open === null
        ? null
        : {
            title: SAVE_DIALOG_TITLE,
            line: periodLineText(open.state.filter.period),
            name: open.name,
            error: open.taken === null ? null : clashText(open.taken),
            saving: open.saving,
            onName: (name) => {
              setOpen({ ...open, name, taken: null });
            },
            onSave: () => {
              void save();
            },
            onCancel: () => {
              setOpen(null);
            },
          },
  };
}
