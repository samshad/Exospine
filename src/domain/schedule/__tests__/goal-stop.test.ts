import { describe, expect, it, vi } from 'vitest';
import {
  type Entry,
  markGoalStop,
  planAutoPay,
  planResolution,
  seriesStoppedAtGoal,
  stopAtGoal,
  undoOf,
  utcMillis,
} from '../..';
import { account, day, standardEntry } from '../../__tests__/standard-entry-fixtures';
import { homeBook, id, idSource, NOW } from './schedule-fixtures';

const contribution = (over: Partial<Entry> = {}): Entry =>
  standardEntry({
    id: id('c1'),
    direction: 'inflow',
    status: 'scheduled',
    scheduleKind: 'repeating',
    occurredOn: day('2027-02-05'),
    dueOn: day('2027-02-05'),
    seriesOn: day('2027-02-05'),
    seriesId: 'c1',
    repeatEvery: 1,
    repeatUnit: 'monthly',
    goalId: 'g1',
    ...over,
  });

const pay = {
  action: 'pay' as const,
  paidOn: day('2027-02-05'),
  amount: null,
  fromNowOn: false,
  nextIds: [id('c2')],
  nextGroup: null,
  now: utcMillis(5_000),
};

describe('the Goal stop rule (story 42)', () => {
  it('makes no next occurrence when the payment reaches the Goal', () => {
    const goalReached = vi.fn((_goal: string, _paid: readonly Entry[]) => true);
    const plan = planResolution([contribution()], { ...pay, goalReached });
    expect(plan.next).toEqual([]);
    expect(plan.rows[0]).toMatchObject({ status: 'posted', nextOccurrenceCreated: false });
    expect(goalReached.mock.calls[0]?.[0]).toBe('g1');
  });

  it('keeps the series going while the Goal is not reached, and with no check', () => {
    expect(
      planResolution([contribution()], { ...pay, goalReached: () => false }).next,
    ).toHaveLength(1);
    expect(planResolution([contribution()], pay).next).toHaveLength(1);
  });

  it('keeps a series with an end date going even when the Goal is reached', () => {
    const plan = planResolution([contribution({ repeatEndOn: day('2027-12-05') })], {
      ...pay,
      goalReached: () => true,
    });
    expect(plan.next).toHaveLength(1);
    expect(plan.rows[0]?.nextOccurrenceCreated).toBe(true);
  });

  it('does not stop a series with no Goal, and never on a skip', () => {
    const goalReached = vi.fn(() => true);
    expect(
      planResolution([contribution({ goalId: null })], { ...pay, goalReached }).next,
    ).toHaveLength(1);
    expect(goalReached).not.toHaveBeenCalled();
    expect(
      planResolution([contribution()], { ...pay, action: 'skip', goalReached }).next,
    ).toHaveLength(1);
  });

  it('marks the Undo record only when the Goal stop dropped the next occurrence', () => {
    const given = planResolution([contribution()], pay);
    const marked = (plan: typeof given, stopped: typeof given) =>
      seriesStoppedAtGoal(markGoalStop(undoOf(stopped, NOW), plan, stopped));
    expect(
      marked(
        given,
        stopAtGoal(given, () => true),
      ),
    ).toBe(true);
    expect(
      marked(
        given,
        stopAtGoal(given, () => false),
      ),
    ).toBe(false);
    // Ended at its end date: no next one, but the Goal did not stop it.
    const ended = planResolution([contribution({ repeatEndOn: day('2027-02-05') })], pay);
    expect(
      marked(
        ended,
        stopAtGoal(ended, () => true),
      ),
    ).toBe(false);
    // An unmarked record that looks stopped is not taken as stopped.
    expect(
      seriesStoppedAtGoal(
        undoOf(
          stopAtGoal(given, () => true),
          NOW,
        ),
      ),
    ).toBe(false);
  });

  it('stops the auto-pay run for a Goal series at the payment that reaches it', () => {
    const rows = [
      contribution({
        dueOn: day('2027-01-05'),
        occurredOn: day('2027-01-05'),
        seriesOn: day('2027-01-05'),
      }),
    ];
    const run = (reachedAt: number) => {
      let calls = 0;
      return planAutoPay(rows, {
        settings: { upcoming: true, repeating: true, subscriptions: true, originalDay: true },
        today: day('2027-04-10'),
        accounts: [account()],
        books: [homeBook()],
        categories: [],
        newId: idSource(),
        now: NOW,
        goalReached: () => {
          calls += 1;
          return calls >= reachedAt;
        },
      });
    };
    expect(run(2).paid).toBe(2);
    expect(run(2).plans[1]?.next).toEqual([]);
    expect(run(2).goalStops).toBe(1);
    expect(run(99).paid).toBe(4);
    expect(run(99).goalStops).toBe(0);
  });

  it('counts only the series the run stopped at their Goal', () => {
    const due = {
      dueOn: day('2027-01-05'),
      occurredOn: day('2027-01-05'),
      seriesOn: day('2027-01-05'),
    };
    const rows = [
      contribution({ ...due, id: id('a1'), seriesId: 'a1', goalId: 'g1' }),
      contribution({ ...due, id: id('b1'), seriesId: 'b1', goalId: 'g2' }),
      contribution({
        ...due,
        id: id('e1'),
        seriesId: 'e1',
        goalId: 'g1',
        repeatEndOn: day('2027-12-05'),
      }),
    ];
    const { plans, paid, goalStops } = planAutoPay(rows, {
      settings: { upcoming: true, repeating: true, subscriptions: true, originalDay: true },
      today: day('2027-01-10'),
      accounts: [account()],
      books: [homeBook()],
      categories: [],
      newId: idSource(),
      now: NOW,
      // g1 is Reached, g2 is not; the series with an end date goes on (story 42).
      goalReached: (goalId) => goalId === 'g1',
    });
    expect(paid).toBe(3);
    expect(plans.map((plan) => plan.next.length)).toEqual([0, 1, 1]);
    expect(goalStops).toBe(1);
  });
});
