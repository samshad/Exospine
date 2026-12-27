import type { RemovedRow } from './bundle';
import type { BinShape } from './bundle-budget';
import { describeRowWithEntries, rowWithEntriesRemoved } from './bundle-row-entries';
import type { ItemPayload } from './item';

/** The Goal variant of a delete target: the Goal and its Scheduled linked Entries. */
export type GoalDeleteTarget = Extract<ItemPayload, { type: 'goal' }>;

/** The rows a Goal delete removes: the Goal, then one Entry marker each (Posted and Skipped stay). */
export const goalRemovedRows = (target: GoalDeleteTarget): RemovedRow[] =>
  rowWithEntriesRemoved('goals', target.goal.id, target.entries);

/** The Recently Deleted item of a deleted Goal; it names what its Scheduled Entries use. */
export function describeGoal(target: GoalDeleteTarget): BinShape {
  const { goal, entries } = target;
  return describeRowWithEntries(
    {
      amountMinor: goal.targetAmount,
      currency: goal.currency,
      itemType: 'goal',
      itemId: goal.id,
      payload: target,
      title: goal.name,
    },
    entries,
    { accountId: null, categoryId: null, bookId: null },
  );
}
