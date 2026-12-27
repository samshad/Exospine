import { err, ok, type Result } from '@/domain';
import { deviceNow } from '@/shared/lib/device-clock';

import type { DbClient } from '../client/db-client';
import { errorMessage } from '../client/error-message';
import { MIGRATIONS } from './migrations';

export interface Migration {
  /** `NNNN-name`; ids sort the order they run in. */
  id: string;
  statements: readonly string[];
}

/** `PRAGMA user_version`: the format of the migration bookkeeping itself (ADR 0008). */
export const FORMAT_VERSION = 1;

export interface MigrateError {
  code: 'newer-schema' | 'migration-failed';
  /** The SQLite message, or what made the data look newer than this app. */
  detail: string;
}

/**
 * Applies every migration not yet recorded, in id order, each in its own
 * transaction that also records its id. Returns the ids it applied. A recorded
 * id this app does not list, or a newer format version, means the data was
 * written by a newer app: refuse with `newer-schema`.
 */
export async function migrate(
  client: DbClient,
  migrations: readonly Migration[] = MIGRATIONS,
): Promise<Result<readonly string[], MigrateError>> {
  try {
    const [version] = await client.query<{ user_version: number }>('PRAGMA user_version');
    const format = version?.user_version ?? 0;
    if (format > FORMAT_VERSION) {
      return err({
        code: 'newer-schema',
        detail: `database format ${String(format)}, app supports ${String(FORMAT_VERSION)}`,
      });
    }

    await client.transaction(
      [
        {
          sql: `CREATE TABLE IF NOT EXISTS schema_migrations (
          id TEXT PRIMARY KEY,
          applied_at INTEGER NOT NULL
        )`,
        },
      ],
      { unchecked: true },
    );
    const recorded = await client.query<{ id: string }>('SELECT id FROM schema_migrations');
    const known = new Set(migrations.map((migration) => migration.id));
    const unknown = recorded.find((row) => !known.has(row.id));
    if (unknown) return err({ code: 'newer-schema', detail: `unknown migration ${unknown.id}` });

    const done = new Set(recorded.map((row) => row.id));
    const pending = migrations
      .filter((migration) => !done.has(migration.id))
      .sort((a, b) => (a.id < b.id ? -1 : a.id > b.id ? 1 : 0));

    const applied: string[] = [];
    for (const migration of pending) {
      await client.transaction(
        [
          ...migration.statements.map((sql) => ({ sql })),
          {
            sql: 'INSERT INTO schema_migrations (id, applied_at) VALUES (?, ?)',
            params: [migration.id, deviceNow()],
          },
        ],
        { unchecked: true },
      );
      applied.push(migration.id);
    }

    // `PRAGMA` takes no bound value, so the (constant) number is spelled in the SQL.
    await client.query(`PRAGMA user_version = ${String(FORMAT_VERSION)}`);
    return ok(applied);
  } catch (error) {
    return err({ code: 'migration-failed', detail: errorMessage(error) });
  }
}
