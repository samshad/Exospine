import type { Migration } from './migrate';

/**
 * Goals and Loans, both complete (02 §2.8, §2.9). Loans also store the count of waiting
 * Installments an archive removed (02 §4.8.12). No SQL foreign keys (ADR 0009): integrity is by app
 * rules. `entries.goal_id` and `entries.loan_id` already exist (0210). M3.3a writes only `goals`.
 */
export const migration0330GoalsLoans: Migration = {
  id: '0330-goals-loans',
  statements: [
    `CREATE TABLE IF NOT EXISTS goals (
      id TEXT PRIMARY KEY,
      name TEXT NOT NULL,
      currency TEXT NOT NULL,
      target_amount INTEGER NOT NULL DEFAULT 0,
      target_date TEXT,
      colour INTEGER,
      icon TEXT,
      emoji TEXT,
      is_pinned INTEGER NOT NULL DEFAULT 1,
      is_archived INTEGER NOT NULL DEFAULT 0,
      sort_order INTEGER NOT NULL DEFAULT 0,
      created_at INTEGER NOT NULL,
      updated_at INTEGER NOT NULL
    )`,
    `CREATE TABLE IF NOT EXISTS loans (
      id TEXT PRIMARY KEY,
      name TEXT NOT NULL,
      direction TEXT NOT NULL,
      principal INTEGER NOT NULL DEFAULT 0,
      currency TEXT NOT NULL,
      book_id TEXT NOT NULL,
      start_mode TEXT NOT NULL,
      account_id TEXT,
      plan_kind TEXT NOT NULL,
      installment_count INTEGER,
      interval_count INTEGER,
      interval_unit TEXT,
      first_due_date TEXT,
      monthly_payment INTEGER,
      monthly_payment_is_manual INTEGER NOT NULL DEFAULT 0,
      counted_category_id TEXT,
      source TEXT,
      product TEXT,
      note TEXT,
      colour INTEGER,
      icon TEXT,
      emoji TEXT,
      archived_installment_count INTEGER,
      is_pinned INTEGER NOT NULL DEFAULT 1,
      is_archived INTEGER NOT NULL DEFAULT 0,
      sort_order INTEGER NOT NULL DEFAULT 0,
      created_at INTEGER NOT NULL,
      updated_at INTEGER NOT NULL
    )`,
  ],
};
