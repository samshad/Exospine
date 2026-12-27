import type { PlanTrim } from '../repositories/loan-plan-trim';
import { useDatabase } from './database-context';

type TrimRecords = Map<string, readonly PlanTrim[]>;

const recordsOf = new WeakMap<object, TrimRecords>();

/**
 * What the deletes of this open database took from payment plans, by the group id of the delete.
 * In memory only: its Undo is offered only in this tab, and a later Restore leaves the plan alone.
 */
export function useTrimRecords(): TrimRecords {
  const { tracker } = useDatabase();
  const known = recordsOf.get(tracker);
  if (known !== undefined) return known;
  const records: TrimRecords = new Map();
  recordsOf.set(tracker, records);
  return records;
}
