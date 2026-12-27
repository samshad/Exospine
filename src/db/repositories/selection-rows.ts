import {
  buildDeleteBundle,
  type DeleteBundle,
  type Entry,
  TRANSFER_KEY_PREFIX,
  type UtcMillis,
} from '@/domain';

import type { ReadClient } from '../client/db-client';
import { ENTRY_COLUMNS } from './entry-columns';
import { type EntryRow, rowToEntry } from './entry-row';
import { placeholders } from './sql-fragment';

/** An Entry the selection holds, with the names the bin titles and bulk dialogs need. */
export interface SelectionRow {
  readonly entry: Entry;
  readonly accountName: string | null;
  readonly categoryName: string | null;
}

/** Keys per query: each key binds one value, well under SQLite's bind limit. */
export const SELECTION_CHUNK = 500;

const SELECT_E = ENTRY_COLUMNS.map((c) => `e.${c}`).join(', ');

interface NamedRow extends EntryRow {
  account_name: string | null;
  category_name: string | null;
}

function toSelectionRow(row: NamedRow): SelectionRow | null {
  const entry = rowToEntry(row);
  return entry === null
    ? null
    : { entry, accountName: row.account_name, categoryName: row.category_name };
}

/**
 * The Entries behind selection keys: an Entry id gives that Entry, `transfer:<group>` gives both
 * halves (outflow first). Reads in chunks of 500 keys, and follows the order of `keys`.
 * A key whose Entry is gone gives nothing.
 */
export async function getSelectionRows(
  client: ReadClient,
  keys: readonly string[],
): Promise<SelectionRow[]> {
  const byId = new Map<string, SelectionRow>();
  const byGroup = new Map<string, SelectionRow[]>();
  for (let start = 0; start < keys.length; start += SELECTION_CHUNK) {
    const chunk = keys.slice(start, start + SELECTION_CHUNK);
    const groups = chunk
      .filter((k) => k.startsWith(TRANSFER_KEY_PREFIX))
      .map((k) => k.slice(TRANSFER_KEY_PREFIX.length));
    const ids = chunk.filter((k) => !k.startsWith(TRANSFER_KEY_PREFIX));
    const rows = await client.query<NamedRow>(
      `SELECT ${SELECT_E}, a.name AS account_name, c.name AS category_name
       FROM entries e
       LEFT JOIN accounts a ON a.id = e.account_id
       LEFT JOIN categories c ON c.id = e.category_id
       WHERE e.id IN (${placeholders(ids.length)})
          OR e.transfer_group IN (${placeholders(groups.length)})
       ORDER BY e.direction DESC, e.id`,
      [...ids, ...groups],
    );
    for (const row of rows) {
      const made = toSelectionRow(row);
      if (made === null) continue;
      byId.set(made.entry.id, made);
      const group = made.entry.transferGroup;
      if (group !== null) byGroup.set(group, [...(byGroup.get(group) ?? []), made]);
    }
  }
  const out: SelectionRow[] = [];
  const seen = new Set<string>();
  for (const key of keys) {
    const found = key.startsWith(TRANSFER_KEY_PREFIX)
      ? (byGroup.get(key.slice(TRANSFER_KEY_PREFIX.length)) ?? [])
      : [byId.get(key)];
    for (const row of found) {
      if (row === undefined || seen.has(row.entry.id)) continue;
      seen.add(row.entry.id);
      out.push(row);
    }
  }
  return out;
}

/** The stamp each id carries now; a deleted row is absent. Chunked under SQLite's bind limit. */
export async function getLiveStamps(
  client: ReadClient,
  ids: readonly string[],
): Promise<Map<string, number>> {
  const live = new Map<string, number>();
  for (let start = 0; start < ids.length; start += SELECTION_CHUNK) {
    const chunk = ids.slice(start, start + SELECTION_CHUNK);
    const rows = await client.query<{ id: string; updated_at: number }>(
      `SELECT id, updated_at FROM entries WHERE id IN (${placeholders(chunk.length)})`,
      chunk,
    );
    for (const row of rows) live.set(row.id, row.updated_at);
  }
  return live;
}

/** The ids still carrying the stamp written for them (02 §4.4.12); a changed or deleted row is left out. */
export async function unchangedIds(
  client: ReadClient,
  items: readonly { readonly id: string; readonly stamp: number }[],
): Promise<Set<string>> {
  const live = await getLiveStamps(
    client,
    items.map((item) => item.id),
  );
  return new Set(items.filter((item) => live.get(item.id) === item.stamp).map((item) => item.id));
}

/** The delete action `groupId` of single Entries as they were read, each with its Category's name. */
export async function entriesDeleteBundle(
  client: ReadClient,
  entries: readonly Entry[],
  now: UtcMillis,
  groupId: string,
): Promise<DeleteBundle> {
  const named = await getSelectionRows(
    client,
    entries.map((entry) => entry.id),
  );
  const names = new Map(named.map(({ entry, categoryName }) => [entry.id, categoryName]));
  return buildDeleteBundle(
    entries.map((entry) => ({
      type: 'entry',
      entry,
      categoryName: names.get(entry.id) ?? null,
    })),
    now,
    groupId,
  );
}
