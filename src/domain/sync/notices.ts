/**
 * The order of the Sync notices and the reading of the stored one. Apart from `status.ts`, which the
 * main chunk loads for `SYNC_NOT_READ` alone.
 */
import type { SyncNotice } from './status';

const ORDER: readonly SyncNotice['kind'][] = [
  'erased',
  'removed',
  'wrong-account',
  'newer-version',
  'currency-clash',
  'join-choice',
  'brake',
  'sign-in-expired',
  'restored',
  'safety-saved',
];

export function orderNotices(notices: readonly SyncNotice[]): SyncNotice[] {
  return [...notices].sort((a, b) => ORDER.indexOf(a.kind) - ORDER.indexOf(b.kind));
}

/** The one notice Sync stores, as JSON: `restored` or `safety-saved`. */
export function readStoredNotice(text: string | null): SyncNotice | null {
  if (text === null) return null;
  let raw: unknown;
  try {
    raw = JSON.parse(text);
  } catch {
    return null;
  }
  if (typeof raw !== 'object' || raw === null) return null;
  const kind: unknown = Reflect.get(raw, 'kind');
  const safetyId: unknown = Reflect.get(raw, 'safetyId');
  if (kind === 'safety-saved' && typeof safetyId === 'string') return { kind, safetyId };
  if (kind !== 'restored') return null;
  return { kind, safetyId: typeof safetyId === 'string' ? safetyId : null };
}
