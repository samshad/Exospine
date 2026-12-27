import { useFormatting } from '@/components/domain';
import { errorMessage, useCsvImport, useImportContext } from '@/db';
import {
  applyImportEdits,
  type BankColumnMap,
  buildImportPlan,
  type ImportOverrides,
  type ImportPlan,
  missingDuplicateChoices,
  utcMillis,
} from '@/domain';
import { deviceNow } from '@/shared/lib/device-clock';
import { newId } from '@/shared/lib/new-id';
import { DeclinedWriteError, isRetryingSave } from '@/shared/lib/retrying-save';
import { useCallback, useMemo, useState } from 'react';

import type { ImportCheckProps } from '../components/ImportCheckStep';
import {
  advanceFromMap,
  backToMap,
  createInitialImportState,
  type CsvImportState,
  failPickStep,
  IMPORT_REFUSED_TEXT,
  markImportDone,
  parseAndDetectFile,
  resetImportState,
  updateBankMap,
  updateImportOverrides,
  validateFileSize,
} from '../model/import-state';
import {
  holdImport,
  isImportHeld,
  useHeldImport,
  useImportEnded,
  useImportSaved,
  useShownImport,
  useUnsaidImportRefusal,
} from './held-imports';

export interface CsvImportPageModel {
  readonly state: CsvImportState;
  readonly check: ImportCheckProps;
  readonly onPickFile: (file: File) => Promise<void>;
  readonly onUpdateBankMap: (patch: Partial<BankColumnMap>) => void;
  readonly onContinueFromMap: () => void;
  readonly onReset: () => void;
}

/** Container hook for `/settings/data-backup/import`: file limits, format detection, planning, and atomic save. */
export function useCsvImportPage(): CsvImportPageModel {
  const { registry } = useFormatting();
  const [state, setState] = useState<CsvImportState>(createInitialImportState);
  const context = useImportContext();
  const csvImport = useCsvImport();
  const [isReadingAgain, setReadingAgain] = useState(false);
  // The file of the last Confirm: what it was refused for is not said of another file.
  const [sentFile, setSentFile] = useState<string | null>(null);
  const { isHeld, kept } = useHeldImport();
  // Only the Import Check has a place for a refusal; one told elsewhere is not told here again.
  useShownImport(state.fileText, state.step === 'check' ? sentFile : null);
  useUnsaidImportRefusal(() => {
    setSentFile(null);
  });

  // The one way to "Import Complete", on whatever step the page shows that file.
  useImportSaved((file, summary) => {
    setState((prev) => (prev.fileText === file ? markImportDone(prev, summary) : prev));
  });
  const { readAgain } = context;
  const readPlanAgain = useCallback(async () => {
    setReadingAgain(true);
    await readAgain();
    setReadingAgain(false);
  }, [readAgain]);
  // Saved, it changed what the plan of the next file is made from; refused, that had changed before.
  useImportEnded(() => void readPlanAgain());
  const hasReadError = context.error !== null;
  const { reset: resetImport, isPending: isSaving, refusedCode } = csvImport;

  const onPickFile = useCallback(async (file: File) => {
    const sizeError = validateFileSize(file.size);
    if (sizeError !== null) {
      setState((prev) => failPickStep(prev, sizeError));
      return;
    }
    try {
      const text = await file.text();
      setState((prev) => parseAndDetectFile(prev, file.name, text));
    } catch {
      setState((prev) => failPickStep(prev, 'Unable to read the selected file.'));
    }
  }, []);

  const onUpdateBankMap = useCallback((patch: Partial<BankColumnMap>) => {
    setState((prev) => updateBankMap(prev, patch));
  }, []);

  const onContinueFromMap = useCallback(() => {
    setState((prev) => advanceFromMap(prev));
  }, []);

  const onBackToMap = useCallback(() => {
    setState((prev) => backToMap(prev));
  }, []);

  const onUpdateOverrides = useCallback((patch: ImportOverrides) => {
    setState((prev) => updateImportOverrides(prev, patch));
  }, []);

  const onReset = useCallback(() => {
    setState(resetImportState());
    // An import still being saved keeps Confirm Import off, or the same rows could be sent twice.
    if (!isSaving) resetImport();
  }, [isSaving, resetImport]);

  const existingBooks = context.data?.existingBooks;
  const existingAccountsData = context.data?.existingAccounts;
  const mainCurrency = context.data?.mainCurrency ?? null;
  const existingCategories = context.data?.existingCategories;
  const existingEntryIds = context.data?.existingEntryIds;
  const existingTransferHalves = context.data?.existingTransferHalves;
  const existingEntryFacts = context.data?.existingEntryFacts;
  const existingBudgets = context.data?.existingBudgets;
  const existingGoals = context.data?.existingGoals;

  const basePlan = useMemo<ImportPlan | null>(() => {
    if (
      state.step !== 'check' ||
      state.table === null ||
      state.format === null ||
      existingBooks === undefined ||
      existingAccountsData === undefined ||
      existingCategories === undefined ||
      existingEntryIds === undefined ||
      existingTransferHalves === undefined ||
      existingEntryFacts === undefined ||
      existingBudgets === undefined ||
      existingGoals === undefined ||
      mainCurrency === null
    ) {
      return null;
    }
    return buildImportPlan({
      table: state.table,
      format: state.format,
      ...(state.bankMap !== null ? { bankMap: state.bankMap } : {}),
      existingBooks,
      existingAccounts: existingAccountsData,
      existingCategories,
      existingEntryIds,
      existingTransferHalves,
      existingEntryFacts,
      existingBudgets,
      existingGoals,
      mainCurrency,
      now: utcMillis(deviceNow()),
      generateId: newId,
      registry,
    });
  }, [
    state.step,
    state.table,
    state.format,
    state.bankMap,
    existingBooks,
    existingAccountsData,
    existingCategories,
    existingEntryIds,
    existingTransferHalves,
    existingEntryFacts,
    existingBudgets,
    existingGoals,
    mainCurrency,
    registry,
  ]);

  const plan = useMemo<ImportPlan | null>(() => {
    if (basePlan === null) return null;
    return applyImportEdits(basePlan, state.overrides);
  }, [basePlan, state.overrides]);

  const onConfirmImport = useCallback(() => {
    const file = state.fileText;
    if (plan === null || file === null || isSaving || isImportHeld()) return;
    // Nothing is skipped or saved twice unseen.
    if (missingDuplicateChoices(plan.possibleDuplicates) > 0) return;
    // The last read failed, so this plan may be old: read first, and let the person look again.
    if (hasReadError) {
      void readPlanAgain();
      return;
    }
    const summary = {
      added: plan.counts.entriesToSave,
      skipped: plan.counts.alreadyPresent + plan.counts.rowsSkipped + plan.counts.duplicatesSkipped,
    };
    setSentFile(file);
    // The page tells of a failure by the mutation's own error.
    void holdImport(file, summary, csvImport.mutateAsync(plan)).catch(() => undefined);
  }, [plan, state.fileText, csvImport, isSaving, hasReadError, readPlanAgain]);

  // "Go back" on the filed-return question is not a failure: the check stays, with no error. A
  // kept import is not one either: the kept line tells of it.
  const failed =
    sentFile !== state.fileText ||
    csvImport.error instanceof DeclinedWriteError ||
    isRetryingSave(csvImport.error)
      ? null
      : csvImport.error;

  return {
    state,
    check: {
      plan,
      existingAccounts: context.data?.existingAccounts ?? [],
      isContextLoading: context.isLoading,
      contextError: context.error ? errorMessage(context.error) : null,
      isSaving,
      // An import is not surely settled: no file can be confirmed.
      isHeld,
      kept,
      // After an import has ended, while the saved data is read anew: the plan is not yet the new one.
      isReadingAgain,
      saveError:
        refusedCode && sentFile === state.fileText
          ? IMPORT_REFUSED_TEXT[refusedCode]
          : failed
            ? errorMessage(failed)
            : null,
      onUpdateOverrides,
      onBackToMap,
      onConfirmImport,
    },
    onPickFile,
    onUpdateBankMap,
    onContinueFromMap,
    onReset,
  };
}
