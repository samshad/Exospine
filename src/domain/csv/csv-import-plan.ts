import { parseEntryId, type EntryId } from '../entries/entry';
import { buildAccountDrafts, materializePlan } from './csv-import-materialize';
import { resolveBooksForRows, resolveCategoriesForRows } from './csv-import-match';
import { importSchedule } from './csv-import-schedule';
import { withTaxRowsChecked } from './csv-import-tax';
import { savedSidesOf } from './csv-import-transfers';
import type {
  AccountMappingItem,
  BuildImportPlanInput,
  ImportCounts,
  ImportOverrides,
  ImportPlan,
} from './csv-import-types';
import { pairImportedTransfers } from './csv-pair';
import { parseCsvRow, type ParsedImportRow } from './csv-parse-row';
import type { ParsedCsvRow } from './csv-rfc4180';

export type { AccountMappingItem, BuildImportPlanInput, ImportCounts, ImportOverrides, ImportPlan };

function makeEntryId(raw: string, fallbackIdx: number): EntryId {
  const res = parseEntryId(raw);
  return res.ok ? res.value : (`imp-${String(fallbackIdx)}` as EntryId);
}

/** Builds an Import Check plan from a parsed CSV table without touching the database. */
export function buildImportPlan(input: BuildImportPlanInput): ImportPlan {
  const {
    table,
    format,
    bankMap,
    existingBooks,
    existingAccounts,
    existingCategories,
    existingEntryIds,
    existingBudgets,
    existingGoals,
    mainCurrency,
    now,
    generateId,
    registry,
  } = input;

  const parseSkipped: string[] = [];
  const parsedRows: ParsedImportRow[] = [];
  const waitingRows = new Map<number, ParsedCsvRow>();
  const rowEntryIds = new Map<number, EntryId>();
  const seenFileIds = new Set<string>();
  const baseNotes: string[] = [];
  let alreadyPresent = 0;
  let hasAttachmentsNote = false;
  const scheduleNotes = new Set<string>();

  for (const rawRow of table.rows) {
    const res = parseCsvRow(rawRow, {
      headers: table.headers,
      format,
      ...(bankMap ? { bankMap } : {}),
      ...(registry ? { registry } : {}),
    });
    if (!res.ok) {
      parseSkipped.push(res.error);
      continue;
    }
    // Before the schedule check, so a row the device already has is counted, never refused.
    if (res.value.id !== null && existingEntryIds.has(res.value.id)) {
      alreadyPresent++;
      continue;
    }
    const scheduled = importSchedule(res.value);
    if (scheduled.kind === 'refused') {
      parseSkipped.push(scheduled.reason);
      continue;
    }
    if (scheduled.kind === 'dropped') scheduleNotes.add(scheduled.note);
    const row = scheduled.row;
    if (row.amount === null) waitingRows.set(rawRow.rowNumber, rawRow);
    if (row.id !== null) {
      if (seenFileIds.has(row.id)) {
        const fresh = makeEntryId(generateId(), row.rowNumber);
        rowEntryIds.set(row.rowNumber, fresh);
        baseNotes.push(
          `Row ${String(row.rowNumber)}: Duplicate ID '${row.id}' in file; assigned a new ID`,
        );
      } else {
        seenFileIds.add(row.id);
        rowEntryIds.set(row.rowNumber, row.id);
      }
    } else {
      rowEntryIds.set(row.rowNumber, makeEntryId(generateId(), row.rowNumber));
    }

    if (row.hasAttachments) hasAttachmentsNote = true;
    parsedRows.push(row);
  }

  const pairing = pairImportedTransfers(parsedRows, format, generateId);
  baseNotes.push(...pairing.notes);
  if (hasAttachmentsNote) baseNotes.push('Attachments will be supported in a later update');
  baseNotes.push(...scheduleNotes);

  const { rowAccountKeys, drafts: accountDrafts } = buildAccountDrafts(
    parsedRows,
    format,
    existingAccounts,
    mainCurrency,
    generateId,
  );
  const { bookByRow, booksToCreate } = resolveBooksForRows(parsedRows, existingBooks, generateId);
  const { categoryByRow, newCategories, guessedCategoryIds } = resolveCategoriesForRows(
    parsedRows,
    pairing.promotedTransferRows,
    existingCategories,
    generateId,
  );

  const planned = materializePlan(
    {
      format,
      tableHeaders: table.headers,
      ...(bankMap ? { bankMap } : {}),
      ...(registry ? { registry } : {}),
      waitingRows,
      existingAccounts,
      existingCategories,
      existingBudgets,
      existingGoals,
      savedEntries: input.existingEntryFacts ?? [],
      now,
      rows: parsedRows,
      rowEntryIds,
      rowAccountKeys,
      accountDrafts,
      pairing,
      savedSides: savedSidesOf(parsedRows, pairing, input.existingTransferHalves ?? [], generateId),
      bookByRow,
      existingBooks,
      booksToCreate,
      categoryByRow,
      newCategories,
      guessedCategoryIds,
      parseSkipped,
      alreadyPresent,
      baseNotes,
    },
    {},
  );
  return withTaxRowsChecked(planned);
}

/** Merges user Account remappings and Category Kind overrides. */
export function mergeImportOverrides(
  base: ImportOverrides,
  patch: ImportOverrides,
): ImportOverrides {
  return {
    accountMappings: {
      ...base.accountMappings,
      ...patch.accountMappings,
    },
    categoryKinds: {
      ...base.categoryKinds,
      ...patch.categoryKinds,
    },
    duplicateChoices: {
      ...base.duplicateChoices,
      ...patch.duplicateChoices,
    },
  };
}

/** Applies user Account remappings and Category Kind edits on top of an ImportPlan. */
export function applyImportEdits(plan: ImportPlan, overrides: ImportOverrides): ImportPlan {
  return withTaxRowsChecked(
    materializePlan(plan._base, mergeImportOverrides(plan.overrides, overrides)),
  );
}
