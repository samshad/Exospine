import { describe, expect, it } from 'vitest';
import type { AccountId } from '../account';
import { closePlanItems, EMPTY_CLOSE_PLAN, planAccountClose } from '../close-plan';
import { waiting, waitingTransfer } from '../../schedule/__tests__/schedule-fixtures';
import { makeAccount } from './fixtures';

const aid = (text: string) => text as AccountId;
const closing = makeAccount({ id: aid('acc1') });
const other = makeAccount({ id: aid('other'), name: 'Other' });
const third = makeAccount({ id: aid('third'), name: 'Third' });

describe('closePlanItems', () => {
  it('chooses the first target by default, Stop when there is none (story 116)', () => {
    const rows = [waiting({ accountId: closing.id })];
    const [withTargets] = closePlanItems(closing, rows, [closing, other, third]);
    expect(withTargets?.choice).toEqual({ kind: 'move', accountId: 'other' });
    expect(withTargets?.targets.map((a) => a.id)).toEqual(['other', 'third']);
    const [alone] = closePlanItems(closing, rows, [closing]);
    expect(alone?.choice).toEqual({ kind: 'stop' });
  });

  it('only stops a Balance Correction, while a bill beside it still moves (#714)', () => {
    const rows = [
      waiting({ accountId: closing.id, kind: 'balance-correction' }),
      waiting({ accountId: closing.id }),
    ];
    const items = closePlanItems(closing, rows, [closing, other]);
    expect(items.map((item) => [item.targets.length, item.choice.kind])).toEqual([
      [0, 'stop'],
      [1, 'move'],
    ]);
  });

  it.each([
    ['loan-payment', 1, 'move'],
    ['loan-principal', 0, 'stop'],
    ['loan-forgiveness', 0, 'stop'],
  ] as const)('a waiting %s row has %i targets: %s (#700)', (kind, targets, choice) => {
    const rows = [waiting({ accountId: closing.id, kind, loanId: 'loan-1' })];
    const items = closePlanItems(closing, rows, [closing, other]);
    expect(items.map((item) => [item.targets.length, item.choice.kind])).toEqual([
      [targets, choice],
    ]);
  });

  it('offers only open Accounts of the same currency', () => {
    const rows = [waiting({ accountId: closing.id })];
    const accounts = [
      closing,
      makeAccount({ id: aid('shut'), isClosed: true }),
      makeAccount({ id: aid('eur'), currency: 'EUR' as typeof closing.currency }),
      other,
    ];
    const [item] = closePlanItems(closing, rows, accounts);
    expect(item?.targets.map((a) => a.id)).toEqual(['other']);
  });

  it('makes one item per Transfer and leaves the other half Account out', () => {
    const [out, into] = waitingTransfer('t1', { accountId: closing.id });
    if (out === undefined || into === undefined) throw new Error('fixture');
    const rows = [out, { ...into, accountId: other.id }];
    const items = closePlanItems(closing, rows, [closing, other, third]);
    expect(items).toHaveLength(1);
    expect(items[0]?.rows).toHaveLength(2);
    expect(items[0]?.targets.map((a) => a.id)).toEqual(['third']);
  });

  it('skips Entries on other Accounts and ones that are not waiting', () => {
    const rows = [
      waiting({ accountId: other.id }),
      waiting({ id: waiting().id, accountId: closing.id, status: 'posted' }),
    ];
    expect(closePlanItems(closing, rows, [closing, other])).toEqual([]);
  });
});

describe('planAccountClose', () => {
  it('groups the moves by target and keeps stopped rows whole', () => {
    const one = waiting({ accountId: closing.id });
    const [out, into] = waitingTransfer('t1', { accountId: closing.id });
    if (out === undefined || into === undefined) throw new Error('fixture');
    const pair = [out, { ...into, accountId: other.id }];
    const plan = planAccountClose(
      [
        { rows: [one], targets: [other], choice: { kind: 'move', accountId: other.id } },
        { rows: pair, targets: [third], choice: { kind: 'move', accountId: third.id } },
        { rows: [waiting({ accountId: closing.id })], targets: [], choice: { kind: 'stop' } },
      ],
      closing.id,
    );
    expect(plan.moves).toEqual([
      { ids: [one.id], from: closing.id, to: other.id },
      { ids: [out.id], from: closing.id, to: third.id },
    ]);
    expect(plan.stops).toHaveLength(1);
  });

  it('has an empty plan for no items', () => {
    expect(planAccountClose([], closing.id)).toEqual(EMPTY_CLOSE_PLAN);
  });
});
