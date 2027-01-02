import {
  type Attachment,
  ATTACHMENT_LIMITS,
  deleteMarker,
  type EntryId,
  parseEntryId,
  utcMillis,
  type UtcMillis,
} from '@/domain';

import type { ReadClient, Statement } from '../client/db-client';
import { gated } from './guarded-delete-statements';
import { entryExistsFor } from './loan-guards';
import { guardedMarkerStatement, markerStands } from './marker-statements';
import { placeholders, SET_STAMP, type SqlFragment, wherePart } from './sql-fragment';
import { ATTACHMENT_COLUMNS } from './table-columns';

interface AttachmentRow extends Record<string, string | number | null> {
  id: string;
  entry_id: string;
  drive_file_id: string;
  file_name: string;
  media_type: string;
  size: number;
  created_at: number;
  updated_at: number;
}

function rowToAttachment(row: AttachmentRow): Attachment | null {
  const entryId = parseEntryId(row.entry_id);
  if (!entryId.ok) return null;
  return {
    id: row.id,
    entryId: entryId.value,
    driveFileId: row.drive_file_id,
    fileName: row.file_name,
    mediaType: row.media_type,
    size: row.size,
    createdAt: utcMillis(row.created_at),
    updatedAt: utcMillis(row.updated_at),
  };
}

/** The Attachments of an Entry, and of both halves of its Transfer, in `compareAttachments` order. */
export async function listAttachments(
  client: ReadClient,
  { entryId, transferGroup }: { readonly entryId: EntryId; readonly transferGroup: string | null },
): Promise<Attachment[]> {
  // A null group matches no row.
  const rows = await client.query<AttachmentRow>(
    `SELECT ${ATTACHMENT_COLUMNS.join(', ')} FROM entry_attachments
      WHERE entry_id = ? OR entry_id IN (SELECT id FROM entries WHERE transfer_group = ?)
      ORDER BY created_at, id`,
    [entryId, transferGroup],
  );
  return rows.flatMap((row) => rowToAttachment(row) ?? []);
}

/** Every stored row, by the Entry it is on. */
export async function attachmentsByEntry(client: ReadClient): Promise<Map<EntryId, Attachment[]>> {
  const rows = await client.query<AttachmentRow>(
    `SELECT ${ATTACHMENT_COLUMNS.join(', ')} FROM entry_attachments`,
  );
  const byEntry = new Map<EntryId, Attachment[]>();
  for (const row of rows) {
    const attachment = rowToAttachment(row);
    if (attachment === null) continue;
    const list = byEntry.get(attachment.entryId);
    if (list) list.push(attachment);
    else byEntry.set(attachment.entryId, [attachment]);
  }
  return byEntry;
}

/** Which of `ids` have at least one Attachment row of their own. */
export async function entriesWithAttachments(
  client: ReadClient,
  ids: readonly EntryId[],
): Promise<Set<EntryId>> {
  if (ids.length === 0) return new Set();
  const rows = await client.query<{ entry_id: EntryId }>(
    `SELECT DISTINCT entry_id FROM entry_attachments
      WHERE entry_id IN (SELECT value FROM json_each(?))`,
    [JSON.stringify(ids)],
  );
  return new Set(rows.map((row) => row.entry_id));
}

/** Which of `ids` have a row or a Delete Marker: what became of them is decided. */
export async function attachmentsSettled(
  client: ReadClient,
  ids: readonly string[],
): Promise<Set<string>> {
  if (ids.length === 0) return new Set();
  const json = JSON.stringify(ids);
  const rows = await client.query<{ id: string }>(
    `SELECT id FROM entry_attachments WHERE id IN (SELECT value FROM json_each(?))
      UNION SELECT row_id AS id FROM delete_markers
      WHERE table_name = 'entry_attachments' AND row_id IN (SELECT value FROM json_each(?))`,
    [json, json],
  );
  return new Set(rows.map((row) => row.id));
}

/*
 * The conditions of a link and an unlink. `of` is SQL that gives the Entry's id: a `?` or a column.
 * An Entry's halves are the Entry itself and, for a Transfer, the other one.
 */
const halvesWhere = (of: string) =>
  `FROM entries e JOIN entries h ON h.id = e.id OR h.transfer_group = e.transfer_group
    WHERE e.id = ${of}`;

/** An Account row that is missing counts as open. */
const noHalfOnClosedAccount = (of: SqlFragment): SqlFragment => ({
  sql: `NOT EXISTS (SELECT 1 ${halvesWhere(of.sql)}
    AND h.account_id IN (SELECT id FROM accounts WHERE is_closed = 1))`,
  params: of.params,
});

/** `of` is what follows `entry_id`: the Entries whose rows count towards the limit. */
const fewerThanLimit = (of: SqlFragment): SqlFragment => ({
  sql: `(SELECT COUNT(*) FROM entry_attachments WHERE entry_id ${of.sql}) < ?`,
  params: [...of.params, ATTACHMENT_LIMITS.perEntryMax],
});

const roomForOneMore = (of: SqlFragment): SqlFragment =>
  fewerThanLimit({ sql: `IN (SELECT h.id ${halvesWhere(of.sql)})`, params: of.params });

/**
 * The row, when its Entry is stored, its id is neither stored nor has a Delete Marker, and `rules`
 * hold.
 */
function insertAttachmentStatement(attachment: Attachment, ...rules: SqlFragment[]): Statement {
  const { id, entryId } = attachment;
  const where = wherePart(
    { sql: 'NOT EXISTS (SELECT 1 FROM entry_attachments WHERE id = ?)', params: [id] },
    {
      sql: `NOT EXISTS (SELECT 1 FROM delete_markers
        WHERE table_name = 'entry_attachments' AND row_id = ?)`,
      params: [id],
    },
    entryExistsFor({ sql: '?', params: [entryId] }),
    ...rules,
  );
  return {
    sql: `INSERT INTO entry_attachments (${ATTACHMENT_COLUMNS.join(', ')})
      SELECT ${placeholders(ATTACHMENT_COLUMNS.length)}
      WHERE ${where.sql}`,
    params: [
      id,
      entryId,
      attachment.driveFileId,
      attachment.fileName,
      attachment.mediaType,
      attachment.size,
      attachment.createdAt,
      attachment.updatedAt,
      ...where.params,
    ],
  };
}

/**
 * Adds the row of a file that is in Drive. It adds nothing when the id is stored or has a Delete
 * Marker, so a second send does nothing and a removed Attachment does not come back.
 */
export function linkAttachmentStatement(attachment: Attachment): Statement {
  const entry: SqlFragment = { sql: '?', params: [attachment.entryId] };
  return insertAttachmentStatement(attachment, noHalfOnClosedAccount(entry), roomForOneMore(entry));
}

/**
 * Adds the row of an imported Attachment: none for a file the Entry names already, and the limit
 * counts this Entry's own rows. A Closed Account takes it, as it takes the imported Entry.
 */
export function importAttachmentStatement(attachment: Attachment): Statement {
  const { entryId, driveFileId } = attachment;
  return insertAttachmentStatement(
    attachment,
    {
      sql: `NOT EXISTS (SELECT 1 FROM entry_attachments
        WHERE entry_id = ? AND drive_file_id = ?)`,
      params: [entryId, driveFileId],
    },
    fewerThanLimit({ sql: '= ?', params: [entryId] }),
  );
}

/**
 * Removes one Attachment: its Delete Marker, then the row. A row whose Entry is not stored is
 * hidden and is never removed here: the Entry can come back by Undo or Restore, with its files.
 */
export function unlinkAttachmentStatements(id: string, stamp: UtcMillis): Statement[] {
  const entry: SqlFragment = { sql: 'entry_attachments.entry_id', params: [] };
  const removable = wherePart(entryExistsFor(entry), noHalfOnClosedAccount(entry));
  const marker = deleteMarker(
    'attachment',
    { table: 'entry_attachments', id, updatedAt: stamp },
    stamp,
  );
  const there = markerStands(marker.id);
  return [
    gated(
      guardedMarkerStatement(marker, stamp, 'FROM entry_attachments WHERE id = ?', [id]),
      wherePart(removable, { sql: `NOT ${there.sql}`, params: there.params }),
    ),
    gated({ sql: 'DELETE FROM entry_attachments WHERE id = ?', params: [id] }, removable),
  ];
}

/**
 * Stamps the Entry, or both halves of its Transfer, for a link made after the save: an Undo that
 * would remove the Entry is then refused. It must stand right after `linkAttachmentStatement`:
 * `changes()` reads the statement before it, so it stamps only when that one added the row.
 */
export function stampEntryStatement(entryId: EntryId, now: UtcMillis): Statement {
  return {
    sql: `UPDATE entries SET ${SET_STAMP}
      WHERE id IN (SELECT h.id ${halvesWhere('?')}) AND changes() = 1`,
    params: [now, entryId],
  };
}
