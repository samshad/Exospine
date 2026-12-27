import { describe, expect, it } from 'vitest';

import type { GoalId } from '@/domain';

import { depositChips, quickDepositPath } from '../model/quick-deposit';

const GOAL = { id: 'g1' as GoalId };
describe('depositChips (story 4)', () => {
  it('offers +10, +50, +100 and Custom, in that order', () => {
    expect(depositChips(2).map((chip) => chip.label)).toEqual(['+10', '+50', '+100', 'Custom']);
  });

  it('writes n x 10^exponent minor units of the Goal currency', () => {
    expect(depositChips(2).map((chip) => chip.amountMinor)).toEqual([1000, 5000, 10000, undefined]);
    expect(depositChips(0).map((chip) => chip.amountMinor)).toEqual([10, 50, 100, undefined]);
    expect(depositChips(3).map((chip) => chip.amountMinor)).toEqual([
      10000,
      50000,
      100000,
      undefined,
    ]);
  });
});

describe('quickDepositPath (stories 5 to 7)', () => {
  it('copies an Entry last Contribution (Account, Category)', () => {
    const path = quickDepositPath(GOAL, { kind: 'entry', accountId: 'chq', categoryId: 'cat-pay' });
    const url = new URL(path, 'http://x');
    expect(url.pathname).toBe('/entries/new');
    expect(Object.fromEntries(url.searchParams)).toEqual({
      goal: 'g1',
      side: 'income',
      account: 'chq',
      category: 'cat-pay',
    });
  });

  it('copies a Transfer last Contribution (From, To)', () => {
    const path = quickDepositPath(GOAL, { kind: 'transfer', fromId: 'chq', toId: 'sav' });
    expect(Object.fromEntries(new URL(path, 'http://x').searchParams)).toEqual({
      goal: 'g1',
      mode: 'transfer',
      from: 'chq',
      to: 'sav',
    });
  });

  it('opens Transfer mode with no Accounts when there is no last Contribution (story 6)', () => {
    const path = quickDepositPath(GOAL, null);
    expect(Object.fromEntries(new URL(path, 'http://x').searchParams)).toEqual({
      goal: 'g1',
      mode: 'transfer',
    });
  });

  it('puts no amount in the address, with the same prefill (story 7)', () => {
    const path = quickDepositPath(GOAL, { kind: 'entry', accountId: 'chq', categoryId: null });
    const params = new URL(path, 'http://x').searchParams;
    expect(params.has('amount')).toBe(false);
    expect(params.get('account')).toBe('chq');
    expect(params.get('goal')).toBe('g1');
  });
});
