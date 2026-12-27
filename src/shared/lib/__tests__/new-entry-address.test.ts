import { describe, expect, it } from 'vitest';

import {
  CALENDAR_PATH,
  entryPath,
  newEntryForBudgetPath,
  newEntryForGoalPath,
  newEntryOnPath,
  newEntryPath,
  newScheduledEntryPath,
  newTransferPath,
  requestedAccountParam,
  requestedBookParam,
  requestedBudgetParam,
  requestedCategoryParam,
  requestedGoalParam,
  requestedTransferTo,
  requestedSideParam,
  requestedDate,
  requestedOverdueOnly,
  requestedSchedule,
  requestedTransfer,
  requestedTransferFrom,
  scheduledPath,
  SUBSCRIPTIONS_PATH,
} from '../new-entry-address';

describe('new-entry-address', () => {
  it('addresses an Entry by id', () => {
    expect(entryPath('e1')).toBe('/entries/e1');
  });
  it('has no parameter without an account', () => {
    expect(newEntryPath()).toBe('/entries/new');
  });
  it('round-trips an account id', () => {
    const path = newEntryPath('acc 1&x');
    expect(requestedAccountParam(path.slice(path.indexOf('?')))).toBe('acc 1&x');
  });
  it('reads null when absent or empty', () => {
    expect(requestedAccountParam('')).toBeNull();
    expect(requestedAccountParam('?account=')).toBeNull();
  });

  it('round-trips the Transfer address with From', () => {
    expect(newTransferPath()).toBe('/entries/new?mode=transfer');
    const path = newTransferPath('acc 1&x');
    const search = path.slice(path.indexOf('?'));
    expect(requestedTransfer(search)).toBe(true);
    expect(requestedTransferFrom(search)).toBe('acc 1&x');
  });
  it('reads no Transfer without mode=transfer, and no From when empty', () => {
    expect(requestedTransfer('?account=a')).toBe(false);
    expect(requestedTransferFrom('?mode=transfer&from=')).toBeNull();
  });

  it('names the Calendar and Subscriptions addresses', () => {
    expect(CALENDAR_PATH).toBe('/entries/calendar');
    expect(SUBSCRIPTIONS_PATH).toBe('/entries/subscriptions');
  });
  it('round-trips the Scheduled address with and without overdue only', () => {
    expect(scheduledPath()).toBe('/entries/scheduled');
    expect(scheduledPath(false)).toBe('/entries/scheduled');
    const path = scheduledPath(true);
    expect(path).toBe('/entries/scheduled?overdue=1');
    expect(requestedOverdueOnly(path.slice(path.indexOf('?')))).toBe(true);
    expect(requestedOverdueOnly('')).toBe(false);
    expect(requestedOverdueOnly('?overdue=0')).toBe(false);
  });
  it('round-trips the Add Scheduled address', () => {
    const path = newScheduledEntryPath();
    expect(path).toBe('/entries/new?schedule=upcoming');
    expect(requestedSchedule(path.slice(path.indexOf('?')))).toBe('upcoming');
    expect(requestedSchedule('')).toBeNull();
    expect(requestedSchedule('?schedule=other')).toBeNull();
  });
  it('round-trips the New Entry on a date address', () => {
    const path = newEntryOnPath('2026-12-31');
    expect(path).toBe('/entries/new?date=2026-12-31');
    expect(requestedDate(path.slice(path.indexOf('?')))).toBe('2026-12-31');
    expect(requestedDate('')).toBeNull();
    expect(requestedDate('?date=')).toBeNull();
  });
  it('round-trips a Budget id and its Side (story 55)', () => {
    for (const side of ['income', 'expense'] as const) {
      const path = newEntryForBudgetPath({
        id: 'bud 1&x',
        kind: 'manual',
        side,
        bookId: 'book 1&x',
      });
      const search = path.slice(path.indexOf('?'));
      expect(path.startsWith('/entries/new?budget=')).toBe(true);
      expect(requestedBudgetParam(search)).toBe('bud 1&x');
      expect(requestedSideParam(search)).toBe(side);
      expect(requestedBookParam(search)).toBe('book 1&x');
    }
  });
  it('leaves the Budget out when the Budget has no link to give (Automatic)', () => {
    const path = newEntryForBudgetPath({
      id: 'bud-1',
      kind: 'automatic',
      side: 'income',
      bookId: 'shop',
    });
    expect(path).toBe('/entries/new?side=income&book=shop');
    expect(requestedBudgetParam(path.slice(path.indexOf('?')))).toBeNull();
  });
  it('reads no Budget or Side from an empty, absent or unknown value', () => {
    expect(requestedBudgetParam('')).toBeNull();
    expect(requestedBudgetParam('?budget=')).toBeNull();
    expect(requestedSideParam('?side=')).toBeNull();
    expect(requestedSideParam('?side=sideways')).toBeNull();
  });
  it('writes and reads every Goal param for an Entry last Contribution (story 5)', () => {
    const path = newEntryForGoalPath({
      goalId: 'goal 1&x',
      last: { kind: 'entry', accountId: 'acc-1', categoryId: 'cat-1' },
    });
    const search = path.slice(path.indexOf('?'));
    expect(path.startsWith('/entries/new?goal=')).toBe(true);
    expect(requestedGoalParam(search)).toBe('goal 1&x');
    expect(requestedAccountParam(search)).toBe('acc-1');
    expect(requestedCategoryParam(search)).toBe('cat-1');
    expect(requestedTransfer(search)).toBe(false);
    expect(requestedSideParam(search)).toBe('income');
  });
  it('writes the Transfer params for a Transfer last Contribution (story 5)', () => {
    const path = newEntryForGoalPath({
      goalId: 'g',
      last: { kind: 'transfer', fromId: 'acc-a', toId: 'acc-b' },
    });
    const search = path.slice(path.indexOf('?'));
    expect(requestedTransfer(search)).toBe(true);
    expect(requestedTransferFrom(search)).toBe('acc-a');
    expect(requestedTransferTo(search)).toBe('acc-b');
    expect(requestedAccountParam(search)).toBeNull();
    expect(requestedSideParam(search)).toBeNull();
  });
  it('writes mode=transfer alone with no last Contribution (stories 6, 26)', () => {
    expect(newEntryForGoalPath({ goalId: 'g', last: null })).toBe(
      '/entries/new?goal=g&mode=transfer',
    );
  });
  it('reads no Goal, To or Category from an empty, absent or bad value', () => {
    expect(requestedGoalParam('?goal=')).toBeNull();
    expect(requestedTransferTo('')).toBeNull();
    expect(requestedCategoryParam('?category=')).toBeNull();
  });
});
