import type { Migration } from './migrate';

/**
 * Budgets and their Category Limits (02 §2.6, §2.7). List columns are JSON text. No SQL foreign
 * keys (ADR 0009): integrity is by app rules. `limit_mode` is stored now and used by M3.2b.
 */
export const migration0320Budgets: Migration = {
  id: '0320-budgets',
  statements: [
    `CREATE TABLE IF NOT EXISTS budgets (
      id TEXT PRIMARY KEY,
      name TEXT NOT NULL,
      currency TEXT NOT NULL,
      book_id TEXT NOT NULL,
      kind TEXT NOT NULL,
      side TEXT NOT NULL,
      amount INTEGER NOT NULL DEFAULT 0,
      limit_mode TEXT NOT NULL DEFAULT 'fixed',
      period_unit TEXT NOT NULL,
      period_length INTEGER NOT NULL DEFAULT 1,
      start_date TEXT NOT NULL,
      end_date TEXT,
      account_ids TEXT NOT NULL DEFAULT '[]',
      included_category_ids TEXT NOT NULL DEFAULT '[]',
      excluded_category_ids TEXT NOT NULL DEFAULT '[]',
      count_balance_corrections INTEGER NOT NULL DEFAULT 0,
      count_loan_entries INTEGER NOT NULL DEFAULT 0,
      count_goal_deposits INTEGER NOT NULL DEFAULT 0,
      colour INTEGER,
      is_pinned INTEGER NOT NULL DEFAULT 1,
      is_archived INTEGER NOT NULL DEFAULT 0,
      sort_order INTEGER NOT NULL DEFAULT 0,
      created_at INTEGER NOT NULL,
      updated_at INTEGER NOT NULL
    )`,
    `CREATE TABLE IF NOT EXISTS budget_category_limits (
      budget_id TEXT NOT NULL,
      category_id TEXT NOT NULL,
      limit_amount INTEGER,
      limit_share INTEGER,
      updated_at INTEGER NOT NULL
    )`,
    `CREATE UNIQUE INDEX IF NOT EXISTS budget_limits_by_budget_category
      ON budget_category_limits (budget_id, category_id)`,
  ],
};
