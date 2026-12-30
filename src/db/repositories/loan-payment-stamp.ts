import {
  type Entry,
  type EntryId,
  nextStamp,
  paymentIdOf,
  type UtcMillis,
  utcMillis,
} from '@/domain';

import type { ReadClient } from '../client/db-client';
import type { LoanActionEnv, Planned } from './loan-action-core';
import { readMarkerTimes } from './loan-guards';

/** The times an action writes with. */
export interface ActionStamps {
  /** For a payment of an Installment: its two times and the marker of that Installment. */
  readonly at: UtcMillis;
  /** What the changed Installments are written with; 0 gives each its own `updated_at + 1`. */
  readonly changedAt: UtcMillis;
}

/**
 * The rows of a planned action as they are written, and its times. A payment of an Installment
 * takes its id from that Installment, so every Device makes the same row; past 64 characters it
 * keeps its random one. Its one time is above the Installment's and above the newest Delete Marker
 * of its id, which an Undo left. The marker of a removed Installment is raised in SQL above that
 * row's own time (`NEXT_STAMP`). Every other action writes its rows as planned, at `env.now`.
 */
export async function stampPayment(
  client: ReadClient,
  { created, paying, ofInstallment }: Planned,
  waiting: ReadonlyMap<EntryId, Entry>,
  { now, stamp }: LoanActionEnv,
): Promise<{ created: readonly Entry[]; stamps: ActionStamps }> {
  const paid = ofInstallment && paying !== null ? waiting.get(paying) : undefined;
  const [first, ...others] = created;
  if (paid === undefined || first === undefined) {
    return { created, stamps: { at: now, changedAt: now } };
  }
  const id = paymentIdOf(paid.id) ?? first.id;
  const marked = (await readMarkerTimes(client, [id])).get(id);
  const afterSource = stamp === 'after-source';
  const base = nextStamp(afterSource ? utcMillis(0) : now, paid.updatedAt);
  const at = marked === undefined ? base : nextStamp(base, marked);
  return {
    created: [{ ...first, id, createdAt: at, updatedAt: at }, ...others],
    stamps: { at, changedAt: afterSource ? utcMillis(0) : at },
  };
}
