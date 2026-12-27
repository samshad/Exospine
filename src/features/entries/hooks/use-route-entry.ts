import { useEntry } from '@/db';
import { type Entry, parseEntryId } from '@/domain';

/** The saved Entry an editor route names, so the route can pick the Entry or the Transfer form. */
export interface RouteEntry {
  /** True while a valid id's Entry is still loading; the route shows nothing until it knows the kind. */
  readonly waiting: boolean;
  /** The saved Entry, or null when the id is missing, malformed or names no Entry. */
  readonly entry: Entry | null;
}

/** Reads the Entry `entryId` names (none on a new Entry). */
export function useRouteEntry(entryId: string | undefined): RouteEntry {
  const parsed = entryId === undefined ? null : parseEntryId(entryId);
  const query = useEntry(parsed?.ok ? parsed.value : null);
  return { waiting: parsed?.ok === true && query.isPending, entry: query.data ?? null };
}
