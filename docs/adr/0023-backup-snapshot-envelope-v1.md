# v1 Backup snapshot envelope

Local Backups (M2.7) and Drive Backups (M5) share one versioned JSON snapshot format (`db/snapshot`) instead of a raw SQLite binary copy. A Backup is a single JSON object containing `formatVersion: 1`, `migrations` (the list of applied `schema_migrations.id` values from ADR 0008), `exportedAt`, `appVersion`, `checksum` (a SHA-256 hex digest over the canonical JSON of `data`), and `data` (all synced tables, excluding `device_preferences`).

Restore enforces a 100 MB file-size cap and validates the envelope, `formatVersion`, `migrations` allowlist (refusing any unknown migration id as from a newer version), and `checksum` in isolation before touching SQLite. Within `formatVersion: 1`, unknown row fields are ignored and any missing newer synced table is treated as empty so stale local rows are cleared. Synced tables are then replaced atomically inside a single `BEGIN ... COMMIT` transaction with `PRAGMA foreign_key_check` and explicit app-level row and reference validation (required fields, types, and core links such as Entry to Account and Book) so any broken reference rolls back cleanly.

## Considered Options

- **Raw SQLite `.db` binary copy.** Dropped: tied to SQLite file internals, cannot be validated in isolation before touching storage, and risks carrying `device_preferences`.
- **Single integer schema version instead of `migrations[]`.** Dropped: conflicts with ADR 0008 per-id migrations tracked in `schema_migrations`.
- **Plain JSON without a checksum.** Dropped: truncated downloads or hand-edited files could restore silently with corrupt data.
