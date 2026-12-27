import type { MinorUnits } from '../money/money';
import type { CategoryKind, CountableEntry, Direction, EntryKind } from './entry-facts';

/** The Direction an Entry of this Category Kind takes: Expense takes money out, Income brings it in; a Refund does the opposite. */
export function directionFor(kind: CategoryKind, refund: boolean): Direction {
  const natural: Direction = kind === 'expense' ? 'outflow' : 'inflow';
  if (!refund) return natural;
  return natural === 'outflow' ? 'inflow' : 'outflow';
}

/** The Category Kind whose ordinary Direction this is: outflow is Expense, inflow is Income. */
export function kindOfDirection(direction: Direction): CategoryKind {
  return direction === 'outflow' ? 'expense' : 'income';
}

/** The Refund rule on bare facts: non-zero, and the Direction opposes the Category Kind. */
export function isRefundOf(kind: CategoryKind, direction: Direction, amount: MinorUnits): boolean {
  return amount !== 0 && direction !== directionFor(kind, false);
}

/** The Entry kinds that take a Side; the one rule `sideOf` and the report reads share. */
export const SIDE_ENTRY_KINDS = ['standard', 'loan-payment', 'loan-forgiveness'] as const;

/** Whether an Entry of this kind takes a Side at all. */
export function takesSide(kind: EntryKind): boolean {
  return (SIDE_ENTRY_KINDS as readonly EntryKind[]).includes(kind);
}

/** The Side an Entry counts on; null for Transfers, Corrections, loan Principal and uncategorised Entries. A loan payment or forgiveness takes the Side of the Category it carries. */
export function sideOf(entry: CountableEntry): CategoryKind | null {
  return takesSide(entry.kind) ? entry.categoryKind : null;
}

/** A Refund is non-zero and its Direction opposes its Category Kind. Derived, never stored. */
export function isRefund(entry: CountableEntry): boolean {
  const side = sideOf(entry);
  return side !== null && isRefundOf(side, entry.direction, entry.amount);
}
