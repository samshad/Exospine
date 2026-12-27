import type { CsvFormat } from './csv-detect';
import { fileTakesOut } from './csv-goal-link';
import type { ParsedImportRow } from './csv-parse-row';

/** Two rows of the file that share a Transfer group. */
export interface ImportedPair {
  readonly firstRow: number;
  readonly secondRow: number;
  /** The halves cannot be one Transfer as the file states them; only one of them is saved. */
  readonly mismatched: boolean;
  /** The two rows say the Transfer takes money out of its Goal. */
  readonly takesOut: boolean;
  /** The second half's own group when the pair must be split; made once, so every plan has the same. */
  readonly spareGroup: string;
}

export interface TransferPairingResult {
  readonly pairs: readonly ImportedPair[];
  readonly transferGroups: ReadonlyMap<number, string | null>;
  readonly promotedTransferRows: ReadonlySet<number>;
  readonly notes: readonly string[];
  readonly oneSidedTransferCount: number;
}

/** The line for a row whose Transfer group is full. */
export const thirdHalfNote = (rowNumber: number): string =>
  `Row ${String(rowNumber)}: Transfer group already has two halves; started a new transfer`;

function addToGroup(
  groups: Map<string, ParsedImportRow[]>,
  rowToGroup: Map<number, string>,
  groupId: string,
  row: ParsedImportRow,
): void {
  const list = groups.get(groupId) ?? [];
  list.push(row);
  groups.set(groupId, list);
  rowToGroup.set(row.rowNumber, groupId);
}

function pairPreV1Transfers(
  allRows: readonly ParsedImportRow[],
  transferRows: readonly ParsedImportRow[],
  generateId: () => string,
  groups: Map<string, ParsedImportRow[]>,
  rowToGroup: Map<number, string>,
  promotedTransferRows: Set<number>,
  notes: string[],
): void {
  const byId = new Map<string, ParsedImportRow>();
  for (const row of allRows) {
    if (row.id !== null && !byId.has(row.id)) byId.set(row.id, row);
  }

  for (const row of transferRows) {
    if (rowToGroup.has(row.rowNumber)) continue;
    const partner = row.pairId !== null ? byId.get(row.pairId) : undefined;
    if (partner && partner.rowNumber !== row.rowNumber) {
      const existingGroup = rowToGroup.get(partner.rowNumber);
      if (existingGroup) {
        const members = groups.get(existingGroup) ?? [];
        if (members.length < 2) {
          addToGroup(groups, rowToGroup, existingGroup, row);
        } else {
          addToGroup(groups, rowToGroup, generateId(), row);
          notes.push(thirdHalfNote(row.rowNumber));
        }
      } else {
        const groupId = generateId();
        if (partner.kind !== 'transfer') promotedTransferRows.add(partner.rowNumber);
        addToGroup(groups, rowToGroup, groupId, partner);
        addToGroup(groups, rowToGroup, groupId, row);
      }
    } else {
      addToGroup(groups, rowToGroup, generateId(), row);
    }
  }
}

function pairV1Transfers(
  transferRows: readonly ParsedImportRow[],
  generateId: () => string,
  groups: Map<string, ParsedImportRow[]>,
  rowToGroup: Map<number, string>,
  notes: string[],
): void {
  for (const row of transferRows) {
    const requestedGroup = row.pairId ?? generateId();
    const existing = groups.get(requestedGroup);
    if (existing && existing.length >= 2) {
      addToGroup(groups, rowToGroup, generateId(), row);
      notes.push(thirdHalfNote(row.rowNumber));
    } else {
      addToGroup(groups, rowToGroup, requestedGroup, row);
    }
  }
}

/** Resolves two-pass pre-v1 `pair_id` links and v1 transfer groups, splitting any 3rd half. */
export function pairImportedTransfers(
  rows: readonly ParsedImportRow[],
  format: CsvFormat,
  generateId: () => string,
): TransferPairingResult {
  const transferGroups = new Map<number, string | null>();
  const promotedTransferRows = new Set<number>();
  const notes: string[] = [];

  const transferRows = rows.filter((r) => r.kind === 'transfer');
  const groups = new Map<string, ParsedImportRow[]>();
  const rowToGroup = new Map<number, string>();

  if (format === 'pre-v1') {
    pairPreV1Transfers(
      rows,
      transferRows,
      generateId,
      groups,
      rowToGroup,
      promotedTransferRows,
      notes,
    );
  } else {
    pairV1Transfers(transferRows, generateId, groups, rowToGroup, notes);
  }

  for (const row of rows) {
    if (row.kind !== 'transfer' && !promotedTransferRows.has(row.rowNumber)) {
      transferGroups.set(row.rowNumber, null);
      if (row.pairId !== null) {
        notes.push(`Row ${String(row.rowNumber)}: pair_id ignored on non-transfer entry`);
      }
    }
  }

  const pairs: ImportedPair[] = [];
  let oneSidedTransferCount = 0;
  for (const [groupId, members] of groups) {
    if (members.length === 2) {
      const [a, b] = members;
      if (a && b) {
        const currencyMismatch =
          a.currency !== null && b.currency !== null && a.currency !== b.currency;
        const sameDirection = a.direction === b.direction;
        pairs.push({
          firstRow: a.rowNumber,
          secondRow: b.rowNumber,
          mismatched: currencyMismatch || sameDirection,
          takesOut: fileTakesOut(a, b),
          spareGroup: generateId(),
        });
      }
    } else if (members.length === 1) {
      oneSidedTransferCount++;
    }
    for (const m of members) {
      transferGroups.set(m.rowNumber, groupId);
    }
  }

  return {
    pairs,
    transferGroups,
    promotedTransferRows,
    notes,
    oneSidedTransferCount,
  };
}
