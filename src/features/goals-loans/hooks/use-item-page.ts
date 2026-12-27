import type { Result } from '@/domain';
import { type Lookup, readLookup } from '@/shared/lib/load-status';

export type ItemLookup<T> = Lookup<'item', T>;

/** The query of one item: `null` data is an item that is gone. */
type ItemQuery<T> = Parameters<typeof readLookup<T | null>>[0];

/**
 * Finds the item named in the address; a bad, missing or binned one is "not found". `useItem` is
 * the item's own query hook (it takes null while the address is bad).
 */
export function useItemLookup<Id, T>(
  rawId: string,
  parseId: (raw: string) => Result<Id, unknown>,
  useItem: (id: Id | null) => ItemQuery<T>,
): ItemLookup<T> {
  const parsed = parseId(rawId);
  const query = useItem(parsed.ok ? parsed.value : null);
  if (!parsed.ok) return { status: 'not-found' };
  const read = readLookup(query);
  if (read.status !== 'read') return read;
  return read.data === null ? { status: 'not-found' } : { status: 'found', item: read.data };
}
