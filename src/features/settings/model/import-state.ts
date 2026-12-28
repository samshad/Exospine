import {
  asksUnsignedAs,
  type BankColumnMap,
  CSV_LIMITS,
  type CsvFormat,
  detectCsvFormat,
  hasRequiredBankColumns,
  type ImportOverrides,
  mergeImportOverrides,
  type ParsedCsvTable,
  parseCsvText,
  presetUnsignedAs,
} from '@/domain';
import type { RefusedCode } from '@/domain/refused-write';

/** What the Import Check says of an import that broke a rule: it is one write, so none of it was saved. */
export const IMPORT_REFUSED_TEXT: Readonly<Record<RefusedCode, string>> = {
  'account-gone':
    'Nothing was imported. An account that this import uses no longer exists. Check the import again before you confirm.',
  'transfer-broken':
    'Nothing was imported. The two sides of a transfer would no longer match. Check the import again before you confirm.',
};

const ANSWER_MISSING = 'Please select Money in or Money out before continuing.';

export type ImportStep = 'pick' | 'map' | 'check' | 'done';

export interface SavedImportSummary {
  readonly added: number;
  readonly skipped: number;
}

export interface CsvImportState {
  readonly step: ImportStep;
  readonly fileName: string | null;
  /** The contents of the picked file: what a held import knows it by. */
  readonly fileText: string | null;
  readonly table: ParsedCsvTable | null;
  readonly format: CsvFormat | null;
  readonly bankMap: BankColumnMap | null;
  readonly overrides: ImportOverrides;
  readonly error: string | null;
  readonly savedSummary: SavedImportSummary | null;
}

export function createInitialImportState(): CsvImportState {
  return {
    step: 'pick',
    fileName: null,
    fileText: null,
    table: null,
    format: null,
    bankMap: null,
    overrides: {},
    error: null,
    savedSummary: null,
  };
}

/** Validates file byte size against the 50 MB limit before reading file contents. */
export function validateFileSize(sizeBytes: number): string | null {
  if (sizeBytes > CSV_LIMITS.maxFileBytes) {
    return 'File is too large (maximum 50 MB).';
  }
  return null;
}

/** Sets a file-level refusal or read error on the pick step. */
export function failPickStep(state: CsvImportState, message: string): CsvImportState {
  return {
    ...state,
    step: 'pick',
    error: message,
  };
}

/** Parses CSV text, enforces row limits, detects format, and routes v1/pre-v1 to check or bank to map. */
export function parseAndDetectFile(
  state: CsvImportState,
  fileName: string,
  text: string,
): CsvImportState {
  const parsed = parseCsvText(text);
  if (!parsed.ok) {
    return {
      ...state,
      step: 'pick',
      fileName,
      fileText: null,
      table: null,
      format: null,
      bankMap: null,
      overrides: {},
      error: parsed.error,
      savedSummary: null,
    };
  }

  const detected = detectCsvFormat(parsed.value);
  return {
    step: detected.format === 'bank' ? 'map' : 'check',
    fileName,
    fileText: text,
    table: parsed.value,
    format: detected.format,
    bankMap: detected.bankMap,
    overrides: {},
    error: null,
    savedSummary: null,
  };
}

/** Updates one or more fields of the BankColumnMap during the map step. */
export function updateBankMap(
  state: CsvImportState,
  patch: Partial<BankColumnMap>,
): CsvImportState {
  if (state.bankMap === null) return state;
  const bankMap = { ...state.bankMap, ...patch };
  // The skip or save choices go by row number, so they do not outlive a change of the mapping.
  const overrides = { ...state.overrides, duplicateChoices: {} };
  // Another amount or Direction column asks again.
  const again = 'amountColumn' in patch || 'directionColumn' in patch || 'amountMode' in patch;
  if (again && state.table !== null) {
    const unsignedAs = presetUnsignedAs(state.table, bankMap);
    return { ...state, bankMap: { ...bankMap, unsignedAs }, overrides, error: null };
  }
  return { ...state, bankMap, overrides, error: null };
}

/** Advances from the bank column mapping step to Import Check if required columns are set. */
export function advanceFromMap(state: CsvImportState): CsvImportState {
  if (state.step !== 'map' || state.bankMap === null) return state;
  if (!hasRequiredBankColumns(state.bankMap)) {
    const missing =
      state.bankMap.dateColumn === null
        ? 'Please select a Date column before continuing.'
        : state.bankMap.amountMode === 'split'
          ? 'Please select a Debit or Credit column before continuing.'
          : 'Please select an Amount column before continuing.';
    return { ...state, error: missing };
  }
  if (asksUnsignedAs(state.bankMap, state.table) && state.bankMap.unsignedAs === null) {
    return { ...state, error: ANSWER_MISSING };
  }
  return {
    ...state,
    step: 'check',
    error: null,
  };
}

/** Returns from Import Check back to Bank column mapping when importing a bank CSV. */
export function backToMap(state: CsvImportState): CsvImportState {
  if (state.format !== 'bank') return state;
  return {
    ...state,
    step: 'map',
    error: null,
  };
}

/** Merges user Account remappings or Category Kind overrides for Import Check. */
export function updateImportOverrides(
  state: CsvImportState,
  patch: ImportOverrides,
): CsvImportState {
  return {
    ...state,
    overrides: mergeImportOverrides(state.overrides, patch),
  };
}

/** Transitions to the completion summary after an atomic import save succeeds. */
export function markImportDone(state: CsvImportState, summary: SavedImportSummary): CsvImportState {
  return {
    ...state,
    step: 'done',
    error: null,
    savedSummary: summary,
  };
}

/** Resets the import flow back to the file picker step. */
export function resetImportState(): CsvImportState {
  return createInitialImportState();
}
