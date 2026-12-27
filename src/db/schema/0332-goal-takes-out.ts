import type { Migration } from './migrate';

/**
 * A linked Transfer that takes money out of its Goal (ADR 0057), 1 on both halves; 0 adds, as on
 * every row from before. Additive: it joins the `entries` table 0210 made. Its number sits below
 * migrations already live, so it also runs on a database that has those.
 */
export const migration0332GoalTakesOut: Migration = {
  id: '0332-goal-takes-out',
  statements: [`ALTER TABLE entries ADD COLUMN goal_takes_out INTEGER NOT NULL DEFAULT 0`],
};
