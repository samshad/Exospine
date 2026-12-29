# v1 Backup snapshot envelope

Local Backups (M2.7) and Drive Backups (M5) share one versioned JSON snapshot format (`db/snapshot`) instead of a raw SQLite binary copy. A Backup is a single JSON object containing `formatVersion: 1`, `migrations` (the list of applied `schema_migrations.id` values from ADR 0008), `exportedAt`, `appVersion`, `checksum` (a SHA-256 hex digest over the canonical JSON of `data`), and `data` (all synced tables, excluding `device_preferences`).

Restore enforces a 100 MB file-size cap and validates the envelope, `formatVersion`, `migrations` allowlist (refusing any unknown migration id as from a newer version), and `checksum` in isolation before touching SQLite. Within `formatVersion: 1`, unknown row fields are ignored and any missing newer synced table is treated as empty so stale local rows are cleared. Explicit app-level validation also checks required fields, types and core links (Entry to Account and Book, Account and Tax Filing to Book), and refuses the file when one is broken. Synced tables are then replaced atomically inside a single `BEGIN ... COMMIT` transaction, so a failed Restore leaves the old data whole. No table declares a foreign key (ADR 0008), so Restore runs no `PRAGMA foreign_key_check`.

A broken optional link does not refuse the file. `repairBackupLinks` repairs it after the checksum and before the write, and the person is told how many links were repaired (#695). A Category, Goal or Loan held in the file's Recently Deleted still counts as there for Entries and Subcategories.

- **Subcategory without its main Category:** goes under the one live, unarchived main Category its Entries name and takes that Category's Kind. If they name none or several, it becomes a main Category. Its Entries and Saved Titles follow it (ADR 0016).
- **Entry without its Category:** takes the place of its Subcategory if that is still there, else has no Category. It is not sent to Needs Attention as in SRS 02 §4.11.
- **Saved Title without its Category:** takes the place of its Subcategory if that is still there, else is dropped.
- **Entry or Saved Title without only its Subcategory:** keeps its Category.
- **Entry without its Goal:** the link is cleared. It is not counted when the file holds a Delete Marker for that Goal, because an expired Goal leaves such links in a healthy file.
- **Entry without its Loan:** becomes an ordinary Entry, but only when it is not a waiting Installment and has an Account and a Category after the repairs above. Other rows of a lost Loan stay as they are and are not counted.
- **Category Limit without its Budget:** is dropped.

A Transfer with one half missing restores as it is and is not counted, because CSV import saves such Transfers on purpose.

## Considered Options

- **Raw SQLite `.db` binary copy.** Dropped: tied to SQLite file internals, cannot be validated in isolation before touching storage, and risks carrying `device_preferences`.
- **Single integer schema version instead of `migrations[]`.** Dropped: conflicts with ADR 0008 per-id migrations tracked in `schema_migrations`.
- **Plain JSON without a checksum.** Dropped: truncated downloads or hand-edited files could restore silently with corrupt data.
