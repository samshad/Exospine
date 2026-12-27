import type { Migration } from './migrate';

/**
 * Saved Reports (M4.3b): a Custom Report kept under a name. `filter` holds the whole report state
 * as its versioned JSON. No SQL foreign keys (ADR 0009) and no index: a person keeps at most 200.
 */
export const migration0430SavedReports: Migration = {
  id: '0430-saved-reports',
  statements: [
    `CREATE TABLE IF NOT EXISTS saved_reports (
      id TEXT PRIMARY KEY,
      name TEXT NOT NULL,
      filter TEXT NOT NULL,
      sort_order INTEGER NOT NULL DEFAULT 0,
      created_at INTEGER NOT NULL,
      updated_at INTEGER NOT NULL
    )`,
  ],
};
