import type { Entry } from '../entries/entry';
import { isRightTransfer } from '../entries/transfer-halves';
import { joinedGoal, takeOutNotes } from './csv-goal-link';
import type { SavedHalf, SavedSide } from './csv-import-types';
import { thirdHalfNote, type TransferPairingResult } from './csv-pair';
import type { ParsedImportRow } from './csv-parse-row';

export interface SettledTransfers {
  readonly entries: Entry[];
  readonly oneSidedTransfers: number;
  /** One line per pair that was split, and per row a saved Transfer had no place for. */
  readonly notes: string[];
  /** One line per half left out because it cannot sit beside the other. */
  readonly skippedRows: string[];
  /** Whether a half lost its Goal link. */
  readonly droppedGoal: boolean;
}

const mismatchLine = (row: number): string =>
  `Row ${String(row)}: Transfer halves must be in the same currency and opposite directions`;

const splitLine = (row: number): string =>
  `Row ${String(row)}: the two sides of this transfer do not match; kept as two separate transfers`;

/** The rows of the file whose Transfer group the device already has. */
export function savedSidesOf(
  rows: readonly ParsedImportRow[],
  pairing: TransferPairingResult,
  saved: readonly SavedHalf[],
  generateId: () => string,
): Map<number, SavedSide> {
  const byGroup = new Map<string, SavedHalf[]>();
  for (const half of saved) {
    if (half.transferGroup === null) continue;
    byGroup.set(half.transferGroup, [...(byGroup.get(half.transferGroup) ?? []), half]);
  }
  const sides = new Map<number, SavedSide>();
  for (const row of rows) {
    const halves = byGroup.get(pairing.transferGroups.get(row.rowNumber) ?? '');
    if (halves === undefined) continue;
    const { currency: statedCurrency, goalId: namedGoalId } = row;
    sides.set(row.rowNumber, { halves, statedCurrency, namedGoalId, spareGroup: generateId() });
  }
  return sides;
}

/**
 * The last word on the file's Transfer pairs, once every row has its Account. A half whose partner
 * is not saved stays, whatever the file said about the pair. Of a mismatched pair only the first is
 * saved. Any other pair that is not right is kept as two one-sided Transfers, because saving it
 * would refuse the whole import. A right pair keeps its Goal only when both halves name the same one,
 * or takes out of it when the file names it on the outgoing row only. A row that comes to a saved
 * half gets the same answers, and the saved half is never changed.
 */
export function settleImportedTransfers(
  /** The Entries to save by row number, in file order. */
  entryByRow: ReadonlyMap<number, Entry>,
  pairing: TransferPairingResult,
  savedSides: ReadonlyMap<number, SavedSide>,
): SettledTransfers {
  const settled = new Map(entryByRow);
  const notes: string[] = [];
  const skippedRows: string[] = [];
  let oneSidedTransfers = pairing.oneSidedTransferCount;
  let droppedGoal = false;

  // Pairing counted every lone half of the file; one that is not saved is not missing its other half.
  const pairedRows = new Set(pairing.pairs.flatMap((p) => [p.firstRow, p.secondRow]));
  for (const [row, group] of pairing.transferGroups) {
    if (group !== null && !pairedRows.has(row) && !entryByRow.has(row)) oneSidedTransfers--;
  }

  const joinedGroups = new Set<string | null>();
  for (const [row, side] of savedSides) {
    const entry = entryByRow.get(row);
    const [half] = side.halves;
    if (entry === undefined || half === undefined) continue;
    // What pairing counted for this row: one when it is alone in the file, none in a pair.
    const counted = pairedRows.has(row) ? 0 : 1;
    const apart = (note: string) => {
      settled.set(row, { ...entry, transferGroup: side.spareGroup });
      notes.push(note);
      oneSidedTransfers += 1 - counted;
    };
    if (side.halves.length > 1 || joinedGroups.has(entry.transferGroup)) {
      apart(thirdHalfNote(row));
    } else if (
      half.direction === entry.direction ||
      (side.statedCurrency !== null && side.statedCurrency !== half.currency)
    ) {
      settled.delete(row);
      skippedRows.push(mismatchLine(row));
      oneSidedTransfers -= counted;
    } else if (!isRightTransfer(half, entry)) {
      apart(splitLine(row));
    } else {
      joinedGroups.add(entry.transferGroup);
      oneSidedTransfers -= counted;
      const { goalId, goalTakesOut, lost } = joinedGoal(entry, side.namedGoalId, half);
      settled.set(row, { ...entry, goalId, goalTakesOut });
      droppedGoal ||= lost;
    }
  }

  for (const { firstRow, secondRow, mismatched, takesOut, spareGroup } of pairing.pairs) {
    // Both rows of a pair share a group, so a saved group was settled above.
    if (savedSides.has(firstRow)) continue;
    const first = entryByRow.get(firstRow);
    const second = entryByRow.get(secondRow);
    if (first === undefined || second === undefined) {
      // A row skipped once its Account is known leaves the other half alone.
      if (first !== second) oneSidedTransfers++;
    } else if (mismatched) {
      settled.delete(secondRow);
      oneSidedTransfers++;
      skippedRows.push(mismatchLine(secondRow));
    } else if (!isRightTransfer(first, second)) {
      settled.set(secondRow, { ...second, transferGroup: spareGroup });
      oneSidedTransfers += 2;
      notes.push(splitLine(secondRow));
    } else if (takesOut && (first.goalId ?? second.goalId) !== null) {
      const goal = { goalId: first.goalId ?? second.goalId, goalTakesOut: true };
      settled.set(firstRow, { ...first, ...goal });
      settled.set(secondRow, { ...second, ...goal });
    } else if (first.goalId !== second.goalId) {
      settled.set(firstRow, { ...first, goalId: null });
      settled.set(secondRow, { ...second, goalId: null });
      droppedGoal = true;
    }
  }
  const entries = [...settled.values()];
  notes.push(...takeOutNotes(entries));
  return { entries, oneSidedTransfers, notes, skippedRows, droppedGoal };
}
