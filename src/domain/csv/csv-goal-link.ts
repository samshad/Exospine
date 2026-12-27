/** Which row of a CSV file carries a Transfer's Goal, and how it is read back (ADR 0057). */
import type { Entry } from '../entries/entry';
import { takesOutByTransfer } from '../goals/progress';

/**
 * The `goal_id` an export of `entries` writes on each row. A take-out has it on its outgoing row
 * only. So an "add" whose incoming half is in the file without a Goal, which counts nothing, is
 * written without it on the outgoing row too, or the file would say "take out".
 */
export function goalIdWriter(entries: readonly Entry[]): (entry: Entry) => string {
  const incomingWithoutGoal = new Set(
    entries
      .filter((e) => e.kind === 'transfer' && e.direction === 'inflow' && e.goalId === null)
      .flatMap((e) => e.transferGroup ?? []),
  );
  return (entry) => {
    if (entry.kind === 'transfer') {
      const blank = takesOutByTransfer(entry)
        ? entry.direction === 'inflow'
        : entry.transferGroup !== null && incomingWithoutGoal.has(entry.transferGroup);
      if (blank) return '';
    }
    return entry.goalId ?? '';
  };
}

type FileHalf = Pick<Entry, 'direction'> & { readonly goalId: string | null };

/** Whether the two rows of a Transfer say "take out": a Goal on the outgoing one, none on the other. */
export function fileTakesOut(one: FileHalf, other: FileHalf): boolean {
  const [out, into] = one.direction === 'outflow' ? [one, other] : [other, one];
  return out.goalId !== null && into.goalId === null;
}

/**
 * What a row joining a saved half ends with, the saved half never being changed: always its answer,
 * and never a Goal the row contradicts. `named` is the row's own `goal_id` in the file. `lost` is
 * true when a Goal link is left behind.
 */
export function joinedGoal(
  entry: Pick<Entry, 'direction' | 'goalId'>,
  named: string | null,
  saved: Pick<Entry, 'goalId' | 'goalTakesOut'>,
): { readonly goalId: Entry['goalId']; readonly goalTakesOut: boolean; readonly lost: boolean } {
  const { goalTakesOut } = saved;
  if (entry.goalId !== null && entry.goalId !== saved.goalId) {
    return { goalId: null, goalTakesOut, lost: true };
  }
  // The incoming row of a take-out names no Goal; that of an add is left as it is, and said.
  if (named === null && entry.direction === 'inflow' && saved.goalId !== null) {
    return goalTakesOut
      ? { goalId: saved.goalId, goalTakesOut, lost: false }
      : { goalId: null, goalTakesOut, lost: true };
  }
  return { goalId: entry.goalId, goalTakesOut, lost: false };
}

/** The Import Check's line for the take-outs it will save, or none. */
export function takeOutNotes(entries: readonly Entry[]): string[] {
  const groups = new Set(
    entries.filter((e) => takesOutByTransfer(e) && e.goalId !== null).map((e) => e.transferGroup),
  );
  return groups.size === 0
    ? []
    : [`Transfers that take money out of a goal: ${String(groups.size)}`];
}
