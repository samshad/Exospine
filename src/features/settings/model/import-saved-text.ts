import type { SavedImportSummary } from './import-state';

/**
 * What the person reads of a saved import, on the page and, when no page shows its file, in the
 * toast (#700). Apart from `import-state`, which would bring the CSV parsing into every start.
 */
export const IMPORT_COMPLETE_TITLE = 'Import Complete';

export const importSavedText = ({ added, skipped }: SavedImportSummary): string =>
  `Saved ${String(added)} ${added === 1 ? 'entry' : 'entries'} (${String(skipped)} skipped).`;

/** What Confirm Import waits for while a possible duplicate has no choice (#748). */
export const missingChoiceText = (missing: number): string =>
  `Choose skip or save for ${String(missing)} more ${missing === 1 ? 'row' : 'rows'}.`;

/** Why Confirm Import is off, as far as the file says it: the line beside the button. */
export const confirmNoteText = (missing: number, entriesToSave: number): string | null => {
  if (missing > 0) return missingChoiceText(missing);
  return entriesToSave === 0 ? 'There are no entries to save from this file.' : null;
};
