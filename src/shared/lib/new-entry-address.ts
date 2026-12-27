/** The named parameter of a location search string, or null when absent or empty. */
function nonEmptyParam(search: string, name: string): string | null {
  const value = new URLSearchParams(search).get(name);
  return value === null || value === '' ? null : value;
}

/** The address of an existing Entry's editor. */
export function entryPath(id: string): string {
  return `/entries/${id}`;
}

/** The address of the new-Entry editor, optionally preselecting an Account. */
export function newEntryPath(accountId?: string): string {
  if (accountId === undefined) return '/entries/new';
  return `/entries/new?${new URLSearchParams({ account: accountId }).toString()}`;
}

/** The `account` parameter of a location search string, or null when absent or empty. */
export function requestedAccountParam(search: string): string | null {
  return nonEmptyParam(search, 'account');
}

/** The address of the new-Transfer editor, optionally with From preselected. */
export function newTransferPath(fromId?: string): string {
  const params = new URLSearchParams({ mode: 'transfer' });
  if (fromId !== undefined) params.set('from', fromId);
  return `/entries/new?${params.toString()}`;
}

/** True when the address asks for the Transfer form (`mode=transfer`). */
export function requestedTransfer(search: string): boolean {
  return new URLSearchParams(search).get('mode') === 'transfer';
}

/** The `from` parameter of a location search string, or null when absent or empty. */
export function requestedTransferFrom(search: string): string | null {
  return nonEmptyParam(search, 'from');
}

/** The address of the Plan page: where the overflow and the "in Plan" links go. */
export const PLAN_PATH = '/plan';

/** The address of the Calendar page. */
export const CALENDAR_PATH = '/entries/calendar';

/** The address of the Subscriptions page. */
export const SUBSCRIPTIONS_PATH = '/entries/subscriptions';

/** The address of the Scheduled page, optionally showing only overdue Entries. */
export function scheduledPath(overdueOnly = false): string {
  return overdueOnly ? '/entries/scheduled?overdue=1' : '/entries/scheduled';
}

/** True when the address asks for overdue Entries only (`overdue=1`). */
export function requestedOverdueOnly(search: string): boolean {
  return new URLSearchParams(search).get('overdue') === '1';
}

/** The address of the new-Entry editor opened as an Upcoming Scheduled Entry. */
export function newScheduledEntryPath(): string {
  return '/entries/new?schedule=upcoming';
}

/** `'upcoming'` when the address asks for a new Upcoming Scheduled Entry, else null. */
export function requestedSchedule(search: string): 'upcoming' | null {
  return new URLSearchParams(search).get('schedule') === 'upcoming' ? 'upcoming' : null;
}

/** The address of the new-Entry editor with its date preset. */
export function newEntryOnPath(date: string): string {
  return `/entries/new?${new URLSearchParams({ date }).toString()}`;
}

/** The `date` parameter of a location search string, or null when absent or empty. */
export function requestedDate(search: string): string | null {
  return nonEmptyParam(search, 'date');
}

/** The new-Entry editor on a Budget's Side and in its Book, linked to the Budget when it is Manual. */
export function newEntryForBudgetPath(budget: {
  id: string;
  kind: 'manual' | 'automatic';
  side: 'income' | 'expense';
  bookId: string;
}): string {
  const { id, kind, side, bookId } = budget;
  const params = { ...(kind === 'manual' ? { budget: id } : {}), side, book: bookId };
  return `/entries/new?${new URLSearchParams(params).toString()}`;
}

/** The `budget` parameter of a location search string, or null when absent or empty. */
export function requestedBudgetParam(search: string): string | null {
  return nonEmptyParam(search, 'budget');
}

/** The `book` parameter of a location search string, or null when absent or empty. */
export function requestedBookParam(search: string): string | null {
  return nonEmptyParam(search, 'book');
}

/** The `side` parameter of a location search string: `income` or `expense`, else null. */
export function requestedSideParam(search: string): 'income' | 'expense' | null {
  const side = nonEmptyParam(search, 'side');
  return side === 'income' || side === 'expense' ? side : null;
}

/** The last Contribution's settings a Goal link prefills from; null when the Goal has none. */
export type GoalPrefill =
  | { kind: 'entry'; accountId: string; categoryId: string | null }
  | { kind: 'transfer'; fromId: string; toId: string };

/**
 * The new-Entry editor linked to a Goal, with the last Contribution's settings
 * (its Account and Category, or its Transfer Accounts). With no last Contribution: Transfer mode alone.
 */
export function newEntryForGoalPath(input: { goalId: string; last: GoalPrefill | null }): string {
  const { goalId, last } = input;
  const params = new URLSearchParams({ goal: goalId });
  if (last === null) params.set('mode', 'transfer');
  else if (last.kind === 'transfer') {
    params.set('mode', 'transfer');
    params.set('from', last.fromId);
    params.set('to', last.toId);
  } else {
    // A Contribution always adds money to the Goal, so the Entry opens as Income.
    params.set('side', 'income');
    params.set('account', last.accountId);
    if (last.categoryId !== null) params.set('category', last.categoryId);
  }
  return `/entries/new?${params.toString()}`;
}

/** The `goal` parameter of a location search string, or null when absent or empty. */
export function requestedGoalParam(search: string): string | null {
  return nonEmptyParam(search, 'goal');
}

/** The `to` parameter of a location search string, or null when absent or empty. */
export function requestedTransferTo(search: string): string | null {
  return nonEmptyParam(search, 'to');
}

/** The `category` parameter of a location search string, or null when absent or empty. */
export function requestedCategoryParam(search: string): string | null {
  return nonEmptyParam(search, 'category');
}
