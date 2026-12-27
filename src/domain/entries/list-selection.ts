import type { Account } from '../accounts/account';
import type { Entry } from './entry';
import { canCopyOff } from './entry-copy';
import { isOnClosedAccount } from '../accounts/account-guards';
import { type ListRow, listRowKey } from './transfer-rows';

/** The list's multi-select, as the rows and the Selection bar use it. */
export interface Selection {
  /** One key per selected row, a Transfer once. Empty when nothing is selected. */
  keys: readonly string[];
  /** True while a selection exists: a row tap then toggles instead of opening. */
  active: boolean;
  isSelected: (row: ListRow) => boolean;
  /** Ticks or unticks a row; with `shift`, selects the loaded rows from the last ticked row. */
  toggle: (row: ListRow, shift: boolean) => void;
  /** Selects every match of the filter, loaded or not. */
  selectAll: () => void;
  /** Clears the selection (also what every successful bulk action calls, D12). */
  clear: () => void;
  bar: SelectionBarState;
}

/** The Entry ids a row holds, so a key made from an id can be matched to the row. */
function entryIds(row: ListRow): string[] {
  return row.type === 'transfer' ? [row.from.id, row.to.id] : [row.entry.id];
}

/**
 * Rewrites any key that names a loaded Transfer half by its Entry id into its `transfer:<group>` key and
 * drops repeats, so one Transfer is one key however it was selected (a lone half ticked before its partner
 * loaded, or "Select all" over a filter only one half matches).
 */
export function normaliseKeys(keys: readonly string[], rows: readonly ListRow[]): string[] {
  const byId = new Map<string, string>();
  for (const row of rows) {
    const key = listRowKey(row);
    for (const id of entryIds(row)) byId.set(id, key);
  }
  return [...new Set(keys.map((key) => byId.get(key) ?? key))];
}

/** Keys of the loaded rows from `anchor` to `target`, both included; just `target` when `anchor` is not loaded. */
export function rangeKeys(
  rows: readonly ListRow[],
  anchor: string | null,
  target: string,
): string[] {
  const all = rows.map(listRowKey);
  const from = anchor === null ? -1 : all.indexOf(anchor);
  const to = all.indexOf(target);
  if (from < 0 || to < 0) return [target];
  return all.slice(Math.min(from, to), Math.max(from, to) + 1);
}

/** Adds `extra` after `keys`, skipping what is already there. */
export function addKeys(keys: readonly string[], extra: readonly string[]): string[] {
  return [...new Set([...keys, ...extra])];
}

/** What the bar needs of a selected Entry (a `SelectionRow` fits). */
interface SelectionRow {
  readonly entry: Pick<Entry, 'id' | 'kind' | 'status' | 'accountId'>;
}

/** What the Selection bar shows, read from the selected Entries (loaded in the list or not). */
export interface SelectionBarState {
  /** "[N] selected": a Transfer counts once. */
  count: number;
  /** A Closed Account row is selected: " · Includes closed accounts". */
  readOnlyArchive: boolean;
  /** A paid Closed Account Standard Entry is selected: "Copy to account…" shows (D3). */
  canCopy: boolean;
  /** The one Entry "Edit" opens: the Entry itself, or a Transfer's From half; null otherwise. */
  editId: string | null;
}

/** Derives the bar's state from the selection keys and the Entries behind them. */
export function selectionBarState(
  keys: readonly string[],
  rows: readonly SelectionRow[] | undefined,
  accounts: readonly Account[],
): SelectionBarState {
  const isClosed = (row: SelectionRow) => isOnClosedAccount(row.entry, accounts);
  const held = rows ?? [];
  return {
    count: keys.length,
    readOnlyArchive: held.some(isClosed),
    canCopy: held.some((row) => canCopyOff(row.entry) && isClosed(row)),
    editId: keys.length === 1 ? (held[0]?.entry.id ?? null) : null,
  };
}

/** The actions the bulk tickets wire in; a button without its handler stays disabled. */
export interface SelectionActions {
  copy?: () => void;
  category?: () => void;
  account?: () => void;
  book?: () => void;
  /** "Remove from this budget": set only while the filter holds exactly one Budget. */
  removeBudget?: () => void;
  /** "Remove from this goal": the Goal page only (M3.3a). */
  removeGoal?: () => void;
  delete?: () => void;
  /** Why a button is disabled (D16, Q26); shown under the bar and as its description. */
  hints?: { account?: string | null; copy?: string | null };
}
