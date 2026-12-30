import { utcMillis, type UtcMillis } from '../dates/instant';
import { type Entry, type EntryId, parseEntryId } from '../entries/entry';
import { hasIdShape } from '../id-shape';
import type { ResolutionPlan } from './resolution';

const NUMBERED = /_n(\d+)$/;

/** The id without its occurrence number: what every occurrence worked out from it starts with. */
export function idBaseOf(id: string): string {
  return id.replace(NUMBERED, '');
}

/**
 * The id of the occurrence after the row `id`, or the next `transferGroup`: `<id>_n1`, or the next
 * number for an id that ends in `_n<number>`. Every Device works out the same one. Null past 64
 * characters: the caller then uses a random id.
 */
export function nextIdOf(id: string): string | null {
  const number = NUMBERED.exec(id)?.[1];
  const next = `${idBaseOf(id)}_n${number === undefined ? '1' : String(BigInt(number) + 1n)}`;
  return hasIdShape(next) ? next : null;
}

/**
 * The id of the payment of the Installment `installmentId`: `<id>_p`, the same on every Device.
 * Null past 64 characters: the caller then uses a random id.
 */
export function paymentIdOf(installmentId: string): EntryId | null {
  const id = parseEntryId(`${installmentId}_p`);
  return id.ok ? id.value : null;
}

/** What is stored under one occurrence id: a row, and the time of its newest Delete Marker. */
export interface NextState {
  readonly stored: boolean;
  readonly markerAt: UtcMillis | null;
}

/** By occurrence id; an id with neither a row nor a marker is absent. */
export type NextStates = ReadonlyMap<string, NextState>;

/**
 * Fits a planned payment to what is stored under its next ids; a Transfer is settled as one. A row
 * that is there is left as it is and none is made. A Delete Marker at or after the new row's stamp
 * means a person deleted it: Auto-pay (`after-source`) makes none, and a press stamps the paid and
 * next rows above the marker. `nextOccurrenceCreated` stays set either way.
 */
export function settleNext(
  plan: ResolutionPlan,
  states: NextStates,
  stamp: 'now' | 'after-source' = 'now',
): ResolutionPlan {
  if (plan.next.some((row) => states.get(row.id)?.stored === true)) return { ...plan, next: [] };
  const deleted = plan.next.flatMap((row) => {
    const at = states.get(row.id)?.markerAt ?? null;
    return at !== null && at >= row.updatedAt ? [at] : [];
  });
  if (deleted.length === 0) return plan;
  if (stamp === 'after-source') return { ...plan, next: [] };
  const above = utcMillis(Math.max(...deleted) + 1);
  const raise = (row: Entry): Entry => ({ ...row, updatedAt: above });
  return {
    before: plan.before,
    rows: plan.rows.map(raise),
    next: plan.next.map((row) => ({ ...raise(row), createdAt: above })),
  };
}
