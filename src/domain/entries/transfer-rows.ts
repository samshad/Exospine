import type { Entry } from './entry';
import { fromFirst } from './transfer-halves';
import { transferUnits } from './transfer-units';

/** One row of the Entries list: an Entry, or a whole Transfer shown as "From → To". */
export type ListRow =
  | { readonly type: 'entry'; readonly entry: Entry }
  | { readonly type: 'transfer'; readonly from: Entry; readonly to: Entry };

/** What `matchKeys` needs from a matched Entry. */
export interface MatchRef {
  readonly id: string;
  readonly transferGroup: string | null;
}

/** Selection keys of a Transfer start with this; the rest is its group id. */
export const TRANSFER_KEY_PREFIX = 'transfer:';

const transferKey = (group: string) => `${TRANSFER_KEY_PREFIX}${group}`;

/**
 * The key an Entry is selected by: its id, or `transfer:<group>` for either half of a Transfer, so a lone
 * half, a paired row and "Select all" over a filter all name one Transfer the same way.
 */
export function selectionKeyOf(
  entry: Pick<Entry, 'kind' | 'transferGroup'> & { readonly id: string },
): string {
  return entry.kind === 'transfer' && entry.transferGroup !== null
    ? transferKey(entry.transferGroup)
    : entry.id;
}

/** The two halves of a group when both are in `halves` (one outflow, one inflow), else null. */
function bothHalves(halves: readonly Entry[]): [Entry, Entry] | null {
  const out = halves.find((half) => half.direction === 'outflow');
  const into = halves.find((half) => half.direction === 'inflow');
  return out !== undefined && into !== undefined ? [out, into] : null;
}

/**
 * Collapses Transfer halves into one row (Q18): both halves present → one row, From first, placed where the
 * first of them appeared; one half → that half as a plain signed row. Everything else keeps its order.
 */
export function pairTransferRows(entries: readonly Entry[]): ListRow[] {
  const unitOf = new Map<Entry, readonly Entry[]>();
  for (const unit of transferUnits(entries)) {
    for (const entry of unit) unitOf.set(entry, unit);
  }
  const rows: ListRow[] = [];
  const done = new Set<readonly Entry[]>();
  for (const entry of entries) {
    const unit = unitOf.get(entry) ?? [entry];
    const pair = bothHalves(unit);
    if (pair === null) {
      rows.push({ type: 'entry', entry });
    } else if (!done.has(unit)) {
      done.add(unit);
      const [from, to] = fromFirst(pair[0], pair[1]);
      rows.push({ type: 'transfer', from, to });
    }
  }
  return rows;
}

/** The selection key of a list row: the Entry id, or `transfer:<group>` for a Transfer, paired or not. */
export function listRowKey(row: ListRow): string {
  return selectionKeyOf(row.type === 'transfer' ? row.from : row.entry);
}

/**
 * Selection keys for matched Entries, named exactly as the list rows are (`selectionKeyOf`): both halves of
 * a group, or one lone half, → one `transfer:<group>`; any other match → its id. Order follows first appearance.
 */
export function matchKeys(matches: readonly MatchRef[]): string[] {
  const keys = new Set<string>();
  for (const { id, transferGroup } of matches) {
    keys.add(
      selectionKeyOf({ id, kind: transferGroup === null ? 'standard' : 'transfer', transferGroup }),
    );
  }
  return [...keys];
}
