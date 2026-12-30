/** The long action `sync_state.job` holds, so that it goes on after a Reload. */
import { type EpochMarker, readEpochMarker } from '@/domain/sync/epoch';
import { isRecord, isText } from '@/shared/lib/json-guards';

export type SyncJob =
  /** `before`: the marker this Restore's place was counted from. */
  | { readonly kind: 'restore'; readonly restoreId: string; readonly before: EpochMarker }
  | { readonly kind: 'erase'; readonly restoreId: string; readonly accountId: string };

/** Null for a text that cannot be read: it then starts nothing, and nothing runs beside it. */
export function readSyncJob(text: string): SyncJob | null {
  let value: unknown;
  try {
    value = JSON.parse(text);
  } catch {
    return null;
  }
  if (!isRecord(value)) return null;
  const { kind, restoreId, before, accountId } = value;
  if (!isText(restoreId)) return null;
  if (kind === 'erase') return isText(accountId) ? { kind, restoreId, accountId } : null;
  if (kind !== 'restore') return null;
  const marker = readEpochMarker(JSON.stringify(before ?? null));
  return marker === null ? null : { kind, restoreId, before: marker };
}
