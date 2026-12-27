import { type RefusedSaves, RefusedWriteError, saveKeys, useSaveState } from '@/db';
import type { Refusal } from '@/domain/refused-write';
import { createHeldSaves, useHoldsAny } from '@/shared/hooks/use-held-saves';
import { createEmitter } from '@/shared/lib/emitter';
import type { KeptState } from '@/shared/lib/kept-state';
import { useEffect, useEffectEvent } from 'react';
import { toast } from 'sonner';

import { IMPORT_COMPLETE_TITLE, importSavedText } from '../model/import-saved-text';
import type { SavedImportSummary } from '../model/import-state';

/** Held by every import: while one is not settled, no file can be confirmed. */
const ANY_IMPORT = '';

/**
 * The CSV import that is not surely settled (#700): one press, one import. It holds the contents of
 * the file, never its name, and the counts of its Confirm. Owner: the Settings feature (Import
 * CSV). Lifetime: from the press until the import settles; module-level so it outlives the page.
 */
const heldImports = createHeldSaves<string | SavedImportSummary>();

/** The file an import page shows, and the file whose refusal it can show on its present step. */
interface PageFiles {
  readonly fileText: string | null;
  readonly sentFile: string | null;
}

/** The import pages that are open now. */
const openPages = new Set<() => PageFiles>();

/** A refusal at the press that no page says. */
const unsaidRefusals = createEmitter<Refusal>();

const IMPORT_TOAST_ID = 'csv-import-saved';

// An import that ends while no page shows its file is told here, once (#700).
heldImports.onSaved(([, file, summary]) => {
  if (typeof file !== 'string' || typeof summary !== 'object') return;
  if ([...openPages].some((page) => page().fileText === file)) return;
  toast.success(IMPORT_COMPLETE_TITLE, {
    id: IMPORT_TOAST_ID,
    description: importSavedText(summary),
  });
});

/** Clear This Device and a Restore save what waits, then remove it: nothing is left to tell of. */
export const forgetImportToast = (): void => {
  toast.dismiss(IMPORT_TOAST_ID);
};

export function holdImport<T>(
  file: string,
  summary: SavedImportSummary,
  write: Promise<T>,
): Promise<T> {
  // Kept and refused later, the lasting message tells of it already: only a refusal at the press.
  void write.catch((error: unknown) => {
    if (!(error instanceof RefusedWriteError)) return;
    // Only the page that sent it has the refusal to show.
    const isSaid = [...openPages].some((page) => {
      const { fileText, sentFile } = page();
      return fileText === file && sentFile === file;
    });
    if (!isSaid) unsaidRefusals.emit(error.refused);
  });
  return heldImports.hold([ANY_IMPORT, file, summary], write);
}

/** Says which files this page shows, so that what it says itself is not said a second time. */
export function useShownImport(fileText: string | null, sentFile: string | null): void {
  const read = useEffectEvent((): PageFiles => ({ fileText, sentFile }));
  useEffect(() => {
    const page = () => read();
    openPages.add(page);
    return () => {
      openPages.delete(page);
    };
  }, []);
}

/** Runs `tell` once for an import refused at the press whose page no longer shows it. */
export function useUnsaidImportRefusal(tell: RefusedSaves['add']): void {
  const onRefused = useEffectEvent((refusal: Refusal) => {
    tell({ key: saveKeys.csvImport, refusal });
  });
  useEffect(
    () =>
      unsaidRefusals.subscribe((refusal) => {
        onRefused(refusal);
      }),
    [],
  );
}

/** Ask it at the press, which can come before a render. */
export const isImportHeld = (): boolean => heldImports.holdsAny([ANY_IMPORT]);

/** Whether an import is held, and what the page says of it while the Save Tracker keeps it. */
export function useHeldImport(): { readonly isHeld: boolean; readonly kept: KeptState } {
  const isHeld = useHoldsAny(heldImports, [ANY_IMPORT]);
  const { failedSinceIdle, unsavedCount } = useSaveState();
  // On its way for the first time is not "not saved" yet.
  return { isHeld, kept: { kept: isHeld && failedSinceIdle, unsavedCount } };
}

/**
 * Runs `then` when the held import has ended, however it ended and whichever page sent it. It runs
 * in the same turn as the end, so what it turns off is off before Confirm can be pressed again.
 */
export function useImportEnded(then: () => void): void {
  const onEnded = useEffectEvent(then);
  useEffect(() => {
    let wasHeld = isImportHeld();
    return heldImports.subscribe(() => {
      const isHeld = isImportHeld();
      if (wasHeld && !isHeld) onEnded();
      wasHeld = isHeld;
    });
  }, []);
}

/** Runs `done` once an import is saved, at the press or later, also one that another page sent. */
export function useImportSaved(done: (file: string, summary: SavedImportSummary) => void): void {
  const onSaved = useEffectEvent((ids: readonly (string | SavedImportSummary)[]) => {
    const [, file, summary] = ids;
    if (typeof file === 'string' && typeof summary === 'object') done(file, summary);
  });
  useEffect(
    () =>
      heldImports.onSaved((ids) => {
        onSaved(ids);
      }),
    [],
  );
}
