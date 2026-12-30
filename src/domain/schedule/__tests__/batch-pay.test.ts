import { describe, expect, it } from 'vitest';
import { type AccountId, planBatchPay, transferUnits, waitingGroups } from '../..';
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

/** A right Transfer goes between two Accounts: out of this one. */
const FAR = account({ id: 'far' as AccountId });

const base = () => ({
  today: day('2027-02-05'),
  kinds: ['upcoming', 'repeating', 'subscription'] as const,
  accounts: [account(), FAR],
  books: [homeBook()],
  categories: [category('food')],
  fallbackId: idSource(),
  now: NOW,
});

describe('planBatchPay', () => {
  it('pays what is due today or earlier today, and leaves later ones', () => {
    const due = waiting({ id: waiting().id, dueOn: day('2027-02-01') });
    const later = waiting({ id: waiting().id, dueOn: day('2027-02-09') });
    const { plans, blocked } = planBatchPay([due, later], base());
    expect(blocked).toBe(0);
    expect(plans).toHaveLength(1);
    expect(plans[0]?.rows[0]).toMatchObject({ status: 'posted', occurredOn: '2027-02-05' });
  });

  it('plans only the bill beside a Balance Correction, and counts the correction (#714)', () => {
    const correction = waiting({ kind: 'balance-correction', categoryId: null });
    const { plans, blocked } = planBatchPay([correction, waiting()], base());
    expect(plans.flatMap((plan) => plan.rows.map((row) => row.kind))).toEqual(['standard']);
    expect(blocked).toBe(1);
  });

  it('only takes the asked kinds', () => {
    const upcoming = waiting({ scheduleKind: 'upcoming' });
    const { plans } = planBatchPay([upcoming], { ...base(), kinds: ['repeating', 'subscription'] });
    expect(plans).toEqual([]);
  });

  it('pays both halves of a Transfer as one', () => {
    const { plans } = planBatchPay(waitingTransfer('g1', { accountId: FAR.id }), base());
    expect(plans).toHaveLength(1);
    expect(plans[0]?.rows.map((row) => row.status)).toEqual(['posted', 'posted']);
    expect(plans[0]?.next).toHaveLength(2);
  });

  it('skips and counts what a Closed Account, archived Book, Category or Subcategory blocks (story 65)', () => {
    const rows = [
      waiting({ id: waiting().id }),
      ...waitingTransfer('g1', { accountId: FAR.id }),
      ...waitingTransfer('g2', { accountId: FAR.id, subcategoryId: category('sub').id }),
    ];
    const cases = [
      { ...base(), accounts: [account({ isClosed: true })] },
      { ...base(), books: [homeBook({ isArchived: true })] },
      { ...base(), categories: [category('food', { isArchived: true })] },
      { ...base(), categories: [category('food'), category('sub', { isArchived: true })] },
    ];
    const results = cases.map((ctx) => planBatchPay(rows, ctx));
    expect(results.map((r) => r.blocked)).toEqual([3, 3, 3, 1]);
    expect(results.map((r) => r.plans.length)).toEqual([0, 0, 0, 2]);
  });

  it('blocks a Transfer when only its other half is blocked', () => {
    const [out, into] = waitingTransfer('g1');
    if (out === undefined || into === undefined) throw new Error('fixture');
    const result = planBatchPay([out, { ...into, categoryId: category('gone').id }], {
      ...base(),
      categories: [category('gone', { isArchived: true })],
    });
    expect(result).toEqual({ plans: [], loans: [], blocked: 1 });
  });
});

describe('waitingGroups and transferUnits', () => {
  it('groups a Transfer by its group, in first-seen order, and a lone half stays alone', () => {
    const [out, into] = waitingTransfer('g1');
    const [lone] = waitingTransfer('g2');
    const single = waiting();
    if (out === undefined || into === undefined || lone === undefined) throw new Error('fixture');
    const rows = [out, single, lone, into];
    expect(transferUnits(rows)).toEqual([[out, into], [single], [lone]]);
  });

  it('a non-transfer row with a transferGroup stays alone beside a real Transfer half', () => {
    const [half] = waitingTransfer('g1');
    const stray = waiting({ transferGroup: 'g1', kind: 'standard' });
    if (half === undefined) throw new Error('fixture');
    expect(transferUnits([half, stray])).toEqual([[half], [stray]]);
    expect(waitingGroups([half, stray])).toEqual([[half], [stray]]);
  });

  it('waitingGroups leaves out rows that are not waiting', () => {
    const posted = waiting({ status: 'posted' });
    const single = waiting();
    expect(waitingGroups([posted, single])).toEqual([[single]]);
  });
});
