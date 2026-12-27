import { useArchiveTaxRate, useUnarchiveTaxRate, useUndoArchiveTaxRate } from '@/db';
import type { TaxRateRecord } from '@/domain';
import { useArchiveToggle } from '@/shared/hooks/use-archive-toggle';
import type { EditorSession } from '@/shared/hooks/use-editor-session';
import type { ArchiveToggleTexts } from '@/shared/lib/archive-toggle';
import { archiveFailedText, undoArchiveFailedText } from '@/shared/lib/manage-row-texts';

import { archivedText, unarchivedText, unarchiveFailedText } from '../model/tax-rate-messages';

const TEXTS: ArchiveToggleTexts = {
  archived: archivedText,
  unarchived: unarchivedText,
  archiveFailed: archiveFailedText,
  undoFailed: undoArchiveFailedText,
  unarchiveFailed: unarchiveFailedText,
};

/**
 * Archive / Unarchive of a saved Tax Rate. They act at once and close the editor, and run
 * through the editor session so they share its in-flight guard with Save.
 */
export function useTaxRateArchive(
  stored: TaxRateRecord | null,
  run: EditorSession['run'],
): () => void {
  return useArchiveToggle(stored, run, {
    texts: TEXTS,
    useArchive: useArchiveTaxRate,
    useUndo: useUndoArchiveTaxRate,
    useUnarchive: useUnarchiveTaxRate,
    archiveInput: (rate) => rate.id,
    undoInput: (_plan, rate) => rate,
  });
}
