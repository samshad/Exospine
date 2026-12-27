import type { Migration } from './migrate';

/** The four Entry indexes: by Account, Transfer group, Category and Book. No other change. */
export const migration0240EntryIndexes: Migration = {
  id: '0240-entry-indexes',
  statements: [
    `CREATE INDEX entries_by_account ON entries(account_id, occurred_on DESC, time_of_day DESC, created_at DESC)`,
    `CREATE INDEX entries_by_transfer_group ON entries(transfer_group) WHERE transfer_group IS NOT NULL`,
    `CREATE INDEX entries_by_category ON entries(category_id)`,
    `CREATE INDEX entries_by_book ON entries(book_id)`,
  ],
};
