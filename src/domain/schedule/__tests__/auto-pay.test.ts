import { describe, expect, it } from 'vitest';
import {
  AUTO_PAY_PASS_CAP,
  DEFAULT_AUTO_PAY_SETTINGS,
  planAutoPay,
  SERIES_PERIOD_CAP,
  type AutoPaySettings,
} from '../..';
import { category } from '../../__tests__/standard-entry-fixtures';
import {
  account,
  day,
  homeBook,
  idSource,
  NOW,
  waiting,
  waitingTransfer,
} from './schedule-fixtures';

const on = (over: Partial<AutoPaySettings> = {}): AutoPaySettings => ({
  upcoming: true,
  repeating: true,
  subscriptions: true,
  originalDay: false,
  ...over,
});
const ctx = (over: Partial<Parameters<typeof planAutoPay>[1]> = {}) => ({
  settings: on(),
  today: day('2027-02-05'),
  accounts: [account()],
  books: [homeBook()],
  categories: [category('food')],
  fallbackId: idSource(),
  states: new Map(),
  now: NOW,
  ...over,
});

describe('planAutoPay', () => {
  it('has Subscriptions on and the rest off by default, and pass cap 50', () => {
    expect(DEFAULT_AUTO_PAY_SETTINGS).toEqual({
      upcoming: false,
      repeating: false,
      subscriptions: true,
      originalDay: true,
    });
    expect(AUTO_PAY_PASS_CAP).toBe(50);
  });

  it('dates each missed Subscription charge on the day it was charged, by default (#703)', () => {
    const missed = waiting({ dueOn: day('2026-09-28'), occurredOn: day('2026-09-28') });
    const { plans } = planAutoPay(
      [missed],
      ctx({ settings: DEFAULT_AUTO_PAY_SETTINGS, today: day('2026-12-03') }),
    );
    expect(plans.map((plan) => plan.rows[0]?.occurredOn)).toEqual([
      '2026-09-28',
      '2026-10-28',
      '2026-11-28',
    ]);
    expect(plans.at(-1)?.next[0]?.dueOn).toBe('2026-12-28');
  });

  it('pays only the switched-on kinds that are due', () => {
    const rows = [
      waiting({ id: waiting().id }),
      waiting({ scheduleKind: 'repeating', seriesId: 'r' }),
      waiting({ scheduleKind: 'upcoming', seriesId: null }),
      waiting({ dueOn: day('2027-02-06'), seriesId: 'l' }),
    ];
    const keep = (settings: AutoPaySettings) => planAutoPay(rows, ctx({ settings })).paid;
    expect(keep(DEFAULT_AUTO_PAY_SETTINGS)).toBe(1);
    expect(keep(on({ repeating: false, upcoming: false }))).toBe(1);
    expect(keep(on())).toBe(3);
    expect(keep({ ...DEFAULT_AUTO_PAY_SETTINGS, subscriptions: false })).toBe(0);
  });

  it('dates the paid Entry today, or on its due date with "original day" (story 108)', () => {
    const row = waiting({ dueOn: day('2027-02-01') });
    const today = planAutoPay([row], ctx({ today: day('2027-02-03') }));
    expect(today.plans[0]?.rows[0]?.occurredOn).toBe('2027-02-03');
    const original = planAutoPay(
      [row],
      ctx({ today: day('2027-02-03'), settings: on({ originalDay: true }) }),
    );
    expect(original.plans[0]?.rows[0]?.occurredOn).toBe('2027-02-01');
  });

  it('leaves a blocked Entry waiting (story 109)', () => {
    const rows = [waiting(), ...waitingTransfer('g1')];
    const blocks = [
      { accounts: [account({ isClosed: true })] },
      { books: [homeBook({ isArchived: true })] },
      { categories: [category('food', { isArchived: true })] },
    ];
    for (const block of blocks)
      expect(planAutoPay(rows, ctx(block))).toEqual({
        plans: [],
        loans: [],
        paid: 0,
        goalStops: 0,
      });
    const sub = waitingTransfer('g2', { subcategoryId: category('sub').id });
    const archivedSub = ctx({
      categories: [category('food'), category('sub', { isArchived: true })],
    });
    expect(planAutoPay(sub, archivedSub).paid).toBe(0);
  });

  it('pays both halves of a Transfer as one paid Entry (story 110)', () => {
    const result = planAutoPay(waitingTransfer('g1', { scheduleKind: 'upcoming' }), ctx());
    expect(result.paid).toBe(1);
    expect(result.plans[0]?.rows.map((row) => row.status)).toEqual(['posted', 'posted']);
  });

  it('pays every missed period one by one (story 106)', () => {
    const { plans, paid } = planAutoPay(
      [waiting({ dueOn: day('2026-12-05'), occurredOn: day('2026-12-05') })],
      ctx(),
    );
    expect(paid).toBe(3);
    expect(plans.map((plan) => plan.rows[0]?.dueOn)).toEqual([
      '2026-12-05',
      '2027-01-05',
      '2027-02-05',
    ]);
    expect(plans.at(-1)?.next[0]?.dueOn).toBe('2027-03-05');
  });

  it('stops at the Series cap and the next run carries on, paying nothing twice (story 107)', () => {
    const long = waiting({
      scheduleKind: 'repeating',
      repeatUnit: 'daily',
      dueOn: day('2017-01-01'),
      occurredOn: day('2017-01-01'),
    });
    const first = planAutoPay([long], ctx({ today: day('2027-12-31') }));
    expect(first.paid).toBe(SERIES_PERIOD_CAP);
    const rest = first.plans.at(-1)?.next[0];
    if (rest === undefined) throw new Error('expected a row left waiting');
    const second = planAutoPay([rest], ctx({ today: day('2027-12-31') }));
    expect(second.plans[0]?.rows[0]?.dueOn).toBe(rest.dueOn);
    expect(first.paid + second.paid).toBe(
      // 2017-01-01 through 2027-12-31 inclusive
      4017,
    );
  });

  it('pays a Series over the cap exactly SERIES_PERIOD_CAP in one run, later passes add nothing', () => {
    const behind = waiting({
      scheduleKind: 'repeating',
      repeatUnit: 'daily',
      seriesId: 'long',
      dueOn: day('2010-01-01'),
      occurredOn: day('2010-01-01'),
    });
    const { plans, paid } = planAutoPay([behind], ctx({ today: day('2027-12-31') }));
    expect(paid).toBe(SERIES_PERIOD_CAP);
    expect(plans).toHaveLength(SERIES_PERIOD_CAP);
    expect(new Set(plans.map((plan) => plan.rows[0]?.dueOn)).size).toBe(SERIES_PERIOD_CAP);
  });

  it('walks each uncapped Series in one pass, paying no period twice, beside a capped one', () => {
    const behind = waiting({
      scheduleKind: 'repeating',
      repeatUnit: 'daily',
      seriesId: 'long',
      dueOn: day('2010-01-01'),
      occurredOn: day('2010-01-01'),
    });
    const short = waiting({ seriesId: 'short', dueOn: day('2027-02-05') });
    const { plans, paid } = planAutoPay([behind, short], ctx({ today: day('2027-12-31') }));
    expect(paid).toBe(SERIES_PERIOD_CAP + 11);
    expect(plans.filter((plan) => plan.rows[0]?.seriesId === 'short')).toHaveLength(11);
    expect(planAutoPay([short], ctx({ today: day('2027-02-05') })).paid).toBe(1);
  });
});
