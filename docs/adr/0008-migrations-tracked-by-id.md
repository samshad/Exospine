# Migrations are tracked one by one, not by a single version number

Several teams add tables at the same time, so migrations do not land in number order. The database therefore records the id of every migration it has applied, and at startup applies any it has not, in id order; a single counter would skip a lower-numbered migration that merged late. Each spec owns a block of ids (see the roadmap) and a migration touches only its own tables, with no foreign keys, so the order between specs never matters. An applied id the app does not know means the data was written by a newer app, and the app refuses to open it.

## Considered Options

- **One counter (`PRAGMA user_version`).** Dropped: with parallel specs, a database at version 30 would never run migration 20. The pragma now only holds the format version (1).
