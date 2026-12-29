import type { BackupData, BackupEntryRow } from '../snapshot/backup-row-schemas';
import { isWaitingRow } from './beaten-auto-pay';
import type { Markers } from './markers';
import {
  type Candidate,
  filledFrom,
  type Side,
  stampOf,
  updatedAt,
  versionsOf,
  winnerOf,
} from './merge-row';

/** What is chosen for one Entry id. */
interface Pick {
  readonly id: string;
  readonly candidates: readonly Candidate<BackupEntryRow>[];
  readonly stored: BackupEntryRow | undefined;
  /** The newest marker of this row that can remove it here. */
  readonly own: number;
  readonly chosen: Candidate<BackupEntryRow>;
  readonly row: BackupEntryRow;
  readonly removed: boolean;
}

/** The ids of every row that is half of this Transfer on any side. */
function halvesOf(sides: readonly Side[], group: string): string[] {
  return sides.flatMap((side) => side.groups.get(group)?.rows.map((row) => row.id) ?? []);
}

/** The newest version that a side holds as a plain row and that this row's markers leave. */
function plainOf({ candidates, stored, own }: Pick): Pick['chosen'] | null {
  const plain = candidates.filter((c) => c.row.transfer_group === null && updatedAt(c.row) > own);
  if (plain.length === 0) return null;
  const winner = winnerOf(plain);
  return { ...winner, row: filledFrom(winner, stored) };
}

/** A half that has to go: a plain version of it stays instead, never a half. */
function asPlain(pick: Pick): Pick | null {
  const plain = plainOf(pick);
  return plain === null ? null : { ...pick, chosen: plain, row: plain.row, removed: false };
}

/**
 * The newest version of each id, unless a marker removes it. The marker of either half of a
 * Transfer counts for both, and half a Transfer never stays alone.
 */
export function mergeEntries(
  sides: readonly Side[],
  markers: Markers,
): Map<string, BackupEntryRow> {
  const versions = versionsOf<BackupEntryRow>(
    'entries',
    (data: BackupData) => data.entries,
    sides,
    (side, row) =>
      row.transfer_group === null ? null : (side.groups.get(row.transfer_group) ?? null),
  );
  // Written after every marker has been read, so that the order of the rows never matters.
  const marks: [string, number][] = [];
  const picks = [...versions].map(([id, { candidates, stored }]): Pick => {
    const chosen = winnerOf(candidates);
    const row = filledFrom(chosen, stored);
    // The merge's own marker on a waiting Installment is left to `settleAutoPayments`.
    const own = isWaitingRow(row)
      ? markers.newestWritten('entries', id)
      : markers.newest('entries', id);
    const pick = { id, candidates, stored, own, chosen, row, removed: false };
    const group = chosen.group === null ? null : row.transfer_group;
    const halves = group === null ? [] : halvesOf(sides, group);
    const removedAt = Math.max(own, ...halves.map((half) => markers.newest('entries', half)));
    if (removedAt < stampOf(chosen)) return pick;
    const plain = group === null ? null : asPlain(pick);
    if (plain !== null) return plain;
    // Without its own marker a half would come back once the other half is gone from every side.
    // It is stamped as the Transfer, not later, so that a newer plain version of it can stay.
    if (own < stampOf(chosen)) marks.push([id, stampOf(chosen)]);
    return { ...pick, removed: true };
  });
  const broken = new Set(
    picks.flatMap(({ candidates, row }) =>
      candidates.flatMap(({ row: { transfer_group: group } }) =>
        group === null || group === row.transfer_group ? [] : [group],
      ),
    ),
  );
  const kept = picks.flatMap((pick) => {
    if (pick.removed) return [];
    const group = pick.row.transfer_group;
    if (group === null || !broken.has(group)) return [pick.row];
    const plain = asPlain(pick);
    if (plain !== null) return [plain.row];
    marks.push([pick.id, stampOf(pick.chosen)]);
    return [];
  });
  for (const [id, at] of marks) markers.mark('entries', id, at);
  return new Map(kept.map((row) => [row.id, row]));
}
