import type { SavedImportSummary } from './import-state';

/**
 * What the person reads of a saved import, on the page and, when no page shows its file, in the
 * toast (#700). Apart from `import-state`, which would bring the CSV parsing into every start.
 */
export const IMPORT_COMPLETE_TITLE = 'Import Complete';

export const importSavedText = ({ added, skipped }: SavedImportSummary): string =>
  `Saved ${String(added)} entries (${String(skipped)} skipped).`;
