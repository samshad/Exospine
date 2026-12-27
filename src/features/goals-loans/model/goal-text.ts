import { countedLabel, type GoalDeadline, type GoalId, type GoalTotalDisplay } from '@/domain';

/** The one home of the Goal texts (plan §6, §10); every Goal screen imports from here. */
export const EDIT_GOALS_TEXT = 'Edit goals & loans';
export const NO_GOALS_TEXT = 'No goals yet';
export const NEW_GOAL_TEXT = 'New goal';
export const LOAD_FAILED_GOALS_TEXT = 'Could not load your goals.';
export const GOAL_REACHED_TEXT = 'Goal reached';

/** The Goal page (stories 24 to 30; 03 §2.5.8; owner texts 1, 19, 20, 21). */
export const ADD_CONTRIBUTION_TEXT = 'Add Contribution';
export const GOAL_LOAD_FAILED_TEXT = 'Could not load the goal.';
export const GOAL_GONE_TEXT = 'This goal no longer exists.';
export const SAVED_LABEL = 'Saved';
export const LEFT_LABEL = 'Left';
export const TARGET_LABEL = 'Target';
export const entriesCountText = (count: number): string =>
  countedLabel(count, { singular: 'entry', plural: 'entries' });

/** The Overview Goals & Loans card (stories 48, 55, 57, 65; D6). */
export const GOALS_LOANS_CARD_TEXT = 'Goals & Loans';
export const MANAGE_LINK_TEXT = 'Manage →';
export const NO_GOALS_OR_LOANS_TEXT = 'No goals or loans yet.';
export const NOTHING_TO_SHOW_TEXT = 'Nothing to show here right now.';
export const LOAD_FAILED_GOALS_LOANS_TEXT = 'Could not load your goals and loans.';

/** Manage goals and loans. */
export const GOALS_MANAGE_PATH = '/plan/goals';

/** The New goal editor. */
export const NEW_GOAL_PATH = '/plan/goals/new';

/** The Goal page address. */
export const goalPath = (id: GoalId): string => `/plan/goals/${id}`;

/** The words between the two amounts of a Goal's amount line (owner text 22). */
export const AMOUNT_WORD: Record<GoalTotalDisplay, string> = {
  saved: 'saved of',
  remaining: 'left of',
};

/** The deadline status under the meter (owner text 2); none for a reached or undated Goal. */
export function deadlineText(deadline: GoalDeadline): string | null {
  const days = (n: number) => countedLabel(n, { singular: 'day', plural: 'days' });
  switch (deadline.kind) {
    case 'left':
      return `${days(deadline.days)} left`;
    case 'today':
      return 'Due today';
    case 'overdue':
      return `Overdue by ${days(deadline.days)}`;
    case 'none':
      return null;
  }
}

/** The pace hint (story 20): "About $50.00/mo for 3 months"; `amount` is the formatted amount. */
export const paceText = (amount: string, months: number): string =>
  `About ${amount}/mo for ${countedLabel(months, { singular: 'month', plural: 'months' })}`;

/** The Manage goals page (stories 11, 12, 15; 03 §2.5.7). */
export const MANAGE_TITLE = 'Manage goals & loans';
export const MANAGE_SUBTITLE = 'Search, reorder, archive, or remove your goals and loans.';
export const SEARCH_GOALS_TEXT = 'Search goals...';
export const ACTIVE_GOALS_TEXT = 'Active goals';
export const ARCHIVED_GOALS_TEXT = 'Archived goals';
export const COMPLETED_TEXT = 'Completed';

/** The Goal editor (opened by a Manage row). */
export const goalEditPath = (id: GoalId): string => `/plan/goals/${id}/edit`;

/** The Goal editor (stories 16 to 23; 03 §2.5.14, owner text 7). */
export const EDIT_GOAL_TEXT = 'Edit goal';
export const GOAL_NAME_ERROR = 'Enter a goal name';
export const CURRENCY_LOCKED_TEXT = 'Currency is locked because this goal has contributions.';
/** Said after `CURRENCY_LOCKED_TEXT` when a changed target stayed with the stored currency. */
export const TARGET_KEPT_TEXT = 'The target amount was not changed.';
export const DATE_IN_PAST_TEXT = 'Pick a target date that is not in the past';
export const PACE_PASSED_TEXT = 'That date has passed, so there is no monthly pace to show.';
export const PACE_REACHED_TEXT = 'Nothing left to save: this goal is already reached.';
export const OPEN_FAILED_TEXT = 'Could not open the goal. Try again.';
export const DISCARD_TEXT = 'You have unsaved changes in this goal.';
export const RECURRING_CONTRIBUTION_TEXT = 'Recurring contribution';

/** The Recurring contribution dialog (stories 36 to 41; owner texts 10, 11, 24). */
export const RECURRING_SAVED_TEXT = 'Recurring contribution saved';
export const RECURRING_FAILED_TEXT =
  "Couldn't save the recurring contribution. Nothing was changed.";
export const NO_INCOME_CATEGORY_TEXT =
  'No income Category yet. Add one in Categories to set this up.';
export const GOAL_ALREADY_REACHED_TEXT = 'This Goal is already reached.';
export const CONTRIBUTION_LOAD_FAILED_TEXT = 'Could not load this Goal. Close and try again.';
export const noOpenAccountText = (currency: string): string =>
  `No open Account uses ${currency}, this Goal's currency. Open or add one to set this up.`;
export const pickTwoAccountsText = (currency: string): string =>
  `Pick two different open accounts in ${currency} to save a Transfer, or switch to Income.`;
export const contributionNoteText = (name: string, left: string): string =>
  `${name} · ${left} left`;
