import type { Entry } from '../entries/entry';
import type { Account } from './account';

export interface AccountMergePlan {
  /** Both halves of Transfers between `source` and `target`, to be deleted whole. */
  readonly deleteTransferHalves: readonly Entry[];
  /** Count of Transfers between `source` and `target` being removed. */
  readonly transferCount: number;
}

function pairTransferGroups(
  source: Account,
  target: Account,
  entries: readonly Entry[],
): Set<string> {
  const onSource = new Set<string>();
  const onTarget = new Set<string>();
  for (const entry of entries) {
    if (entry.kind !== 'transfer' || entry.transferGroup === null) continue;
    if (entry.accountId === source.id) onSource.add(entry.transferGroup);
    else if (entry.accountId === target.id) onTarget.add(entry.transferGroup);
  }
  const both = new Set<string>();
  for (const group of onSource) {
    if (onTarget.has(group)) both.add(group);
  }
  return both;
}

/**
 * Picks the Transfers between source and target, whose both halves are deleted whole (02 §4.3.9); every other Entry on source moves to target inside the merge write.
 */
export function planAccountMerge(
  source: Account,
  target: Account,
  entries: readonly Entry[],
): AccountMergePlan {
  const betweenPair = pairTransferGroups(source, target, entries);
  const deleteTransferHalves = entries.filter(
    (entry) =>
      entry.kind === 'transfer' &&
      entry.transferGroup !== null &&
      betweenPair.has(entry.transferGroup),
  );
  return { deleteTransferHalves, transferCount: betweenPair.size };
}
