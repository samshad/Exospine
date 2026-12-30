// @vitest-environment node
import {
  DEFAULT_AUTO_PAY_SETTINGS,
  planAutoPay,
  planResolution,
  utcMillis,
  type AccountId,
  type NextStates,
} from '../..';
import { describe, expect, it } from 'vitest';
import { account, day, homeBook, id, NOW, waiting, waitingTransfer } from './schedule-fixtures';

const fallback = () => 'fb-rand';
const ACC2 = 'acc-2' as AccountId;

const autoCtx = (states: NextStates = new Map()) => ({
  settings: { ...DEFAULT_AUTO_PAY_SETTINGS, repeating: true, subscriptions: true },
  today: day('2027-04-10'),
  accounts: [account(), account({ id: ACC2, name: 'Savings' })],
  books: [homeBook()],
  categories: [],
  fallbackId: fallback,
  states,
  now: NOW,
});

describe('after-source stamps and Boss-Man refinement #1 (Transfer shared stamp)', () => {
  it('stamps a single Auto-pay entry and its next row at source.updatedAt + 1 while paidOn stays today', () => {
    const row = waiting({
      id: id('s1'),
      dueOn: day('2027-02-05'),
      occurredOn: day('2027-02-05'),
      updatedAt: utcMillis(1_200),
    });
    const plan = planResolution([row], {
      action: 'pay',
      paidOn: day('2027-02-10'),
      amount: null,
      fromNowOn: false,
      fallbackId: fallback,
      stamp: 'after-source',
      now: utcMillis(99_999),
    });
    expect(plan.rows[0]?.updatedAt).toBe(1_201);
    expect(plan.rows[0]?.occurredOn).toBe('2027-02-10');
    expect(plan.next[0]?.id).toBe('s1_n1');
    expect(plan.next[0]?.createdAt).toBe(1_201);
    expect(plan.next[0]?.updatedAt).toBe(1_201);
  });

  it('gives both halves of a Transfer and both next halves ONE shared stamp max(updatedAt) + 1', () => {
    const [out, into] = waitingTransfer('tg', {
      dueOn: day('2027-02-05'),
      occurredOn: day('2027-02-05'),
    });
    if (out === undefined || into === undefined) throw new Error('fixture');
    const uneven = [
      { ...out, updatedAt: utcMillis(1_000) },
      { ...into, accountId: ACC2, updatedAt: utcMillis(2_500) },
    ];

    const plan = planResolution(uneven, {
      action: 'pay',
      paidOn: day('2027-02-05'),
      amount: null,
      fromNowOn: false,
      fallbackId: fallback,
      stamp: 'after-source',
      now: utcMillis(99_999),
    });
    expect(plan.rows.map((r) => r.updatedAt)).toEqual([2_501, 2_501]);
    expect(plan.next.map((r) => r.updatedAt)).toEqual([2_501, 2_501]);
    expect(plan.next.map((r) => r.createdAt)).toEqual([2_501, 2_501]);

    // Also via planAutoPay end-to-end.
    const auto = planAutoPay(uneven, {
      ...autoCtx(),
      today: day('2027-02-05'),
    });
    expect(auto.plans).toHaveLength(1);
    expect(auto.plans[0]?.rows.map((r) => r.updatedAt)).toEqual([2_501, 2_501]);
    expect(auto.plans[0]?.next.map((r) => r.updatedAt)).toEqual([2_501, 2_501]);
    expect(auto.plans[0]?.next.map((r) => r.createdAt)).toEqual([2_501, 2_501]);
  });
});

describe('multi-period Auto-pay walk', () => {
  it('increments consecutive stamps by 1 across missed periods and produces sequential _n ids', () => {
    const start = waiting({
      id: id('rent'),
      dueOn: day('2027-02-05'),
      occurredOn: day('2027-02-05'),
      updatedAt: utcMillis(1_000),
    });
    const { plans, paid } = planAutoPay([start], autoCtx());
    expect(paid).toBe(3);
    expect(plans.map((p) => p.rows[0]?.id)).toEqual(['rent', 'rent_n1', 'rent_n2']);
    expect(plans.map((p) => p.rows[0]?.updatedAt)).toEqual([1_001, 1_002, 1_003]);
    expect(plans.map((p) => p.next[0]?.id)).toEqual(['rent_n1', 'rent_n2', 'rent_n3']);
    expect(plans.map((p) => p.next[0]?.updatedAt)).toEqual([1_001, 1_002, 1_003]);
  });

  it('stops walking when the next row is already stored, and pays a waiting due next row once', () => {
    const feb = waiting({
      id: id('rent'),
      dueOn: day('2027-02-05'),
      occurredOn: day('2027-02-05'),
      updatedAt: utcMillis(1_000),
    });
    const mar = waiting({
      id: id('rent_n1'),
      dueOn: day('2027-03-05'),
      occurredOn: day('2027-03-05'),
      seriesId: 'rent',
      updatedAt: utcMillis(2_000),
    });
    const states: NextStates = new Map([['rent_n1', { stored: true, markerAt: null }]]);
    const { plans, paid } = planAutoPay([feb, mar], autoCtx(states));

    // feb pays without making rent_n1; mar pays once from waiting (making rent_n2);
    // then rent_n2 pays (making rent_n3). Total 3 periods, rent_n1 paid exactly once.
    expect(paid).toBe(3);
    expect(plans.map((p) => p.rows[0]?.id)).toEqual(['rent', 'rent_n1', 'rent_n2']);
    expect(plans[0]?.next).toEqual([]);
    expect(plans[0]?.rows[0]?.nextOccurrenceCreated).toBe(true);
    expect(plans[1]?.rows[0]?.updatedAt).toBe(2_001);
    expect(plans[1]?.next[0]?.id).toBe('rent_n2');
    expect(plans[2]?.rows[0]?.updatedAt).toBe(2_002);
    expect(plans[2]?.next[0]?.id).toBe('rent_n3');
  });

  it('stops walking when the next row is stored and NOT due (future or already posted)', () => {
    const feb = waiting({
      id: id('rent'),
      dueOn: day('2027-02-05'),
      occurredOn: day('2027-02-05'),
      updatedAt: utcMillis(1_000),
    });
    const states: NextStates = new Map([['rent_n1', { stored: true, markerAt: null }]]);
    const { plans, paid } = planAutoPay([feb], autoCtx(states));
    expect(paid).toBe(1);
    expect(plans[0]?.rows[0]?.id).toBe('rent');
    expect(plans[0]?.next).toEqual([]);
  });

  it('stops walking when the next row has a Delete Marker at or after its stamp', () => {
    const feb = waiting({
      id: id('rent'),
      dueOn: day('2027-02-05'),
      occurredOn: day('2027-02-05'),
      updatedAt: utcMillis(1_000),
    });
    const states: NextStates = new Map([
      ['rent_n1', { stored: false, markerAt: utcMillis(1_001) }],
    ]);
    const { plans, paid } = planAutoPay([feb], autoCtx(states));
    expect(paid).toBe(1);
    expect(plans[0]?.rows[0]?.id).toBe('rent');
    expect(plans[0]?.rows[0]?.nextOccurrenceCreated).toBe(true);
    expect(plans[0]?.next).toEqual([]);
  });
});
