/** What the app says about Sync, and the order of its notices. */
import type { UtcMillis } from '../dates/instant';

export type SyncNotice =
  | { readonly kind: 'erased' }
  | { readonly kind: 'removed' }
  | { readonly kind: 'wrong-account'; readonly tiedEmail: string | null }
  | {
      readonly kind: 'newer-version';
      readonly found: number;
      readonly supported: number;
      readonly device: string;
    }
  | {
      readonly kind: 'currency-clash';
      readonly code: string;
      readonly devices: readonly [string, string];
    }
  | { readonly kind: 'join-choice' }
  | { readonly kind: 'brake'; readonly count: number; readonly device: string }
  | { readonly kind: 'sign-in-expired' }
  | { readonly kind: 'restored'; readonly safetyId: string | null }
  | { readonly kind: 'safety-saved'; readonly safetyId: string };

export interface SyncStatus {
  /** False until the first read; nothing below says anything yet. */
  readonly ready: boolean;
  readonly activity: 'off' | 'uploading' | 'up-to-date' | 'waiting' | 'offline';
  readonly waiting: number;
  readonly lastUploadAt: UtcMillis | null;
  readonly trouble: 'busy' | 'full' | 'failed' | null;
  /** The names of the Devices whose file is damaged. */
  readonly damaged: readonly string[];
  /** Already in order. */
  readonly notices: readonly SyncNotice[];
}

/** The status before the first read. */
export const SYNC_NOT_READ: SyncStatus = {
  ready: false,
  activity: 'off',
  waiting: 0,
  lastUploadAt: null,
  trouble: null,
  damaged: [],
  notices: [],
};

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
