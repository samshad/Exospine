import type { SavedReportId } from '@/domain';

import {
  planDeleteSavedReport,
  undoDeleteSavedReportStatements,
} from '../repositories/saved-report-delete-repository';
import { saveKeys } from '../save/save-keys';
import { BIN_REFRESH } from './bin-refresh';
import { useRowDelete, useUndoRowDelete } from './read-then-write';

/** The delete key of one report: a Save Changes or Rename on the same report never replaces it. */
const deleteKey = (id: SavedReportId) => saveKeys.savedReportAction(`delete-${id}`);

/**
 * Moves a Saved Report to Recently Deleted with its Delete Marker; the result is
 * `{ kind: 'deleted'; itemId }` (Undo takes the `itemId`), or `{ kind: 'gone' }` when it was
 * already gone. A write another tab held back plans once more from fresh reads.
 */
export const useDeleteSavedReport = () =>
  useRowDelete(
    'saved_reports',
    'savedReportId',
    deleteKey,
    planDeleteSavedReport,
    BIN_REFRESH,
    true,
  );

/** Undoes a Saved Report delete while its item is present; refused like a restore (name, cap). */
export const useUndoDeleteSavedReport = () =>
  useUndoRowDelete(undoDeleteSavedReportStatements, BIN_REFRESH);
