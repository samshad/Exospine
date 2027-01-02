import type { BackupEnvelope, Entry } from '@/domain';

import type { ReadClient, Statement } from '../client/db-client';
import { errorMessage } from '../client/error-message';
import { buildBackupSnapshot } from '../snapshot/export-snapshot';

/**
 * What Sync keeps on this Device only. `autoFrom` and `recording-paused` are also stored in
 * `sync_state`, by this file's own statements.
 */
export type SyncStateKey =
  | 'recording'
  | 'seq'
  | 'epoch'
  | 'restoreId'
  | 'lastUploadAt'
  | `seen:${string}`
  | 'ownRevision'
  | 'asked'
  | 'job'
  | 'notice';

export async function getSyncState(client: ReadClient, key: SyncStateKey): Promise<string | null> {
  const rows = await client.query<{ value: string }>('SELECT value FROM sync_state WHERE key = ?', [
    key,
  ]);
  return rows[0]?.value ?? null;
}

export function setSyncStateStatement(key: SyncStateKey, value: string): Statement {
  return {
    sql: `INSERT INTO sync_state (key, value) VALUES (?, ?)
      ON CONFLICT (key) DO UPDATE SET value = excluded.value`,
    params: [key, value],
  };
}

/** As `setSyncStateStatement`, and nothing once a Clear has taken `recording` away. */
export function setSyncStateIfRecordingStatement(key: SyncStateKey, value: string): Statement {
  return {
    sql: `INSERT INTO sync_state (key, value) SELECT ?, ? WHERE ${RECORDING_SQL}
      ON CONFLICT (key) DO UPDATE SET value = excluded.value`,
    params: [key, value],
  };
}

export function deleteSyncStateStatement(key: SyncStateKey): Statement {
  return { sql: 'DELETE FROM sync_state WHERE key = ?', params: [key] };
}

const SEQ_SQL = "COALESCE((SELECT value FROM sync_state WHERE key = 'seq'), '0')";
const RECORDING_SQL = "EXISTS (SELECT 1 FROM sync_state WHERE key = 'recording')";

/** What a merge is planned on. Clear empties both, so `seq` alone would not show it at 0. */
export interface MergeBase {
  /** How many changes were recorded so far; 0 before the first. */
  readonly seq: number;
  readonly recording: boolean;
}

export async function readMergeBase(client: ReadClient): Promise<MergeBase> {
  const rows = await client.query<{ seq: string; recording: number }>(
    `SELECT ${SEQ_SQL} AS seq, ${RECORDING_SQL} AS recording`,
  );
  return { seq: Number(rows[0]?.seq ?? 0), recording: rows[0]?.recording === 1 };
}

export async function readSeq(client: ReadClient): Promise<number> {
  return (await readMergeBase(client)).seq;
}

/**
 * The data to upload and the `seq` it covers. `seq` is read first, so that a save in between is
 * only uploaded again.
 */
export async function readUploadCopy(
  client: ReadClient,
): Promise<{ seq: number; snapshot: BackupEnvelope }> {
  const seq = await readSeq(client);
  return { seq, snapshot: await buildBackupSnapshot(client) };
}

/** After an upload of the copy read at `seq`: what it holds no longer waits. */
export function forgetUploaded(seq: number): Statement {
  return { sql: 'DELETE FROM sync_changes WHERE seq <= ?', params: [seq] };
}

/** Every file in Drive is read again before the next upload. */
export const FORGET_SEEN_FILES: Statement = {
  sql: "DELETE FROM sync_state WHERE key = 'ownRevision' OR key GLOB 'seen:*'",
};

/**
 * For a write that replaces all synced data: nothing waits any more, and every file in Drive is
 * read again.
 */
export const FORGET_DRIVE_NOTES: readonly Statement[] = [
  { sql: 'DELETE FROM sync_changes' },
  FORGET_SEEN_FILES,
];

/**
 * The changed items a person knows of: markers and Recently Deleted copies are not counted, nor
 * are Attachments, whose Entry is stamped with them.
 */
export async function countWaiting(client: ReadClient): Promise<number> {
  const rows = await client.query<{ n: number }>(
    `SELECT COUNT(*) AS n FROM sync_changes
     WHERE table_name NOT IN ('delete_markers', 'recently_deleted', 'entry_attachments')`,
  );
  return rows[0]?.n ?? 0;
}

/** Whether anything waits for an upload, markers and Recently Deleted copies included. */
export async function hasUnsent(client: ReadClient): Promise<boolean> {
  const rows = await client.query<{ n: number }>('SELECT EXISTS (SELECT 1 FROM sync_changes) AS n');
  return rows[0]?.n === 1;
}

/** The item keys of the Entries Auto-pay made or paid that nobody has touched or uploaded since. */
export async function readAutoMade(client: ReadClient): Promise<ReadonlySet<string>> {
  const rows = await client.query<{ item_key: string }>(
    "SELECT item_key FROM sync_changes WHERE table_name = 'entries' AND auto = 1",
  );
  return new Set(rows.map((row) => row.item_key));
}

/** The items of the stored Entries named by a JSON list of `[id, updated_at, created_at]`. */
const ITEMS_OF = `SELECT COALESCE(e.transfer_group, e.id)
  FROM json_each(?) j CROSS JOIN entries e ON e.id = json_extract(j.value, '$[0]')`;

/**
 * The statements of an Auto-pay write, marking what it made as Auto-pay's own. `written` holds the
 * rows as planned; of one written twice, the last counts. A row is marked only when this very write
 * changed it and it has the plan's times, so a write that was held back, or is sent again after a
 * person's change, marks nothing. Without `recording` there is no line and no mark.
 */
export function markAutoPaid(
  statements: readonly Statement[],
  written: readonly Entry[],
): Statement[] {
  if (statements.length === 0) return [];
  const last = new Map(written.map((row) => [row.id, [row.id, row.updatedAt, row.createdAt]]));
  return [
    // The `seq` before this write, for as long as the write runs.
    {
      sql: `INSERT OR REPLACE INTO sync_state (key, value)
        SELECT 'autoFrom', ${SEQ_SQL}
        WHERE ${RECORDING_SQL}`,
    },
    ...statements,
    {
      sql: `UPDATE sync_changes SET auto = 1
        WHERE table_name = 'entries'
          AND seq > (SELECT CAST(value AS INTEGER) FROM sync_state WHERE key = 'autoFrom')
          AND item_key IN (${ITEMS_OF}
            AND e.updated_at = json_extract(j.value, '$[1]')
            AND e.created_at = json_extract(j.value, '$[2]'))`,
      params: [JSON.stringify([...last.values()])],
    },
    { sql: "DELETE FROM sync_state WHERE key = 'autoFrom'" },
  ];
}

/**
 * Takes the Auto-pay mark from the items of these Entries: from each named with a null stamp, and
 * from each still stored with the stamp given.
 */
export function clearAutoMarks(entries: readonly (readonly [string, number | null])[]): Statement {
  return {
    sql: `UPDATE sync_changes SET auto = 0
      WHERE table_name = 'entries' AND auto = 1 AND item_key IN (${ITEMS_OF}
        AND e.updated_at = COALESCE(json_extract(j.value, '$[1]'), e.updated_at))`,
    params: [JSON.stringify(entries)],
  };
}

/** Stops the triggers, without making a Device that never joined a recording one. */
export const PAUSE_RECORDING: Statement = {
  sql: "UPDATE sync_state SET key = 'recording-paused' WHERE key = 'recording'",
};

export const RESUME_RECORDING: Statement = {
  sql: "UPDATE sync_state SET key = 'recording' WHERE key = 'recording-paused'",
};

/**
 * Fails the whole write, by a NULL value, when a change was recorded since `base` was read, or
 * `recording` came or went.
 */
export function failIfChangedSince(base: MergeBase): Statement {
  return {
    sql: `INSERT INTO sync_state (key, value) SELECT 'stale-merge', NULL
      WHERE ${SEQ_SQL} <> ? OR ${RECORDING_SQL} <> ?`,
    params: [String(base.seq), base.recording ? 1 : 0],
  };
}

/** Fails the whole write, by a NULL value, once a Clear has taken `recording` away. */
export const FAIL_IF_NOT_RECORDING: Statement = {
  sql: `INSERT INTO sync_state (key, value) SELECT 'stale-merge', NULL WHERE NOT ${RECORDING_SQL}`,
};

/** True for the failure of `failIfChangedSince`, and for no failure of storage. */
export function isChangedSinceError(error: unknown): boolean {
  return errorMessage(error).includes('NOT NULL constraint failed: sync_state.value');
}
