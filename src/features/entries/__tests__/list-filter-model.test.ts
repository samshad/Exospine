import { testCategory } from '@/db/testing';
import {
  type Account,
  type AccountId,
  cleanFilter,
  type Budget,
  type BudgetId,
  type CategoryId,
  EMPTY_FILTER,
  type Goal,
  type GoalId,
  type Loan,
  type LoanId,
} from '@/domain';
import { EMPTY_SESSION } from '@/shared/lib/list-session';
import { beforeEach, describe, expect, it } from 'vitest';

import { readSession, writeSession } from '../hooks/list-session-storage';

const account = (value: string) => ({ id: value as AccountId }) as Account;
const cat = (value: string) => value as CategoryId;

describe('cleanFilter', () => {
  const accounts = [account('a1')];
  const budgets = [{ id: 'b1' as BudgetId }] as Budget[];
  const categories = [
    testCategory({ id: cat('c1') }),
    testCategory({ id: cat('s1'), parentId: cat('c1') }),
  ];

  it('drops Account, Category and Subcategory ids that name no record', () => {
    const filter = {
      ...EMPTY_FILTER,
      accountIds: ['a1', 'zz'] as AccountId[],
      categoryIds: [cat('c1'), cat('zz')],
      subcategoryIds: [cat('s1'), cat('c1'), cat('zz')],
    };
    const clean = cleanFilter(filter, accounts, categories, budgets);
    expect(clean.accountIds).toEqual(['a1']);
    expect(clean.categoryIds).toEqual([cat('c1')]);
    expect(clean.subcategoryIds).toEqual([cat('s1')]);
  });

  it('drops Budget ids that name no Budget (ADR 0018)', () => {
    const filter = { ...EMPTY_FILTER, budgetIds: ['b1', 'zz'] as BudgetId[], noBudget: true };
    const clean = cleanFilter(filter, accounts, categories, budgets);
    expect(clean.budgetIds).toEqual(['b1']);
    expect(clean.noBudget).toBe(true);
    expect(cleanFilter(filter, accounts, categories, undefined)).toBe(filter);
  });

  it('drops Goal and Loan ids that name no record, keeping "No goal" and "No loan"', () => {
    const goals = [{ id: 'g1' as GoalId }] as Goal[];
    const loans = [{ id: 'l1' as LoanId }] as Loan[];
    const filter = {
      ...EMPTY_FILTER,
      goalIds: ['g1', 'zz'] as GoalId[],
      noGoal: true,
      loanIds: ['zz', 'l1'] as LoanId[],
      noLoan: true,
    };
    const clean = cleanFilter(filter, accounts, categories, budgets, goals, loans);
    expect(clean.goalIds).toEqual(['g1']);
    expect(clean.loanIds).toEqual(['l1']);
    expect(clean.noGoal && clean.noLoan).toBe(true);
    expect(cleanFilter(clean, accounts, categories, budgets, goals, loans)).toBe(clean);
  });

  it('leaves Goal and Loan ids alone while their lists are not given', () => {
    const filter = { ...EMPTY_FILTER, goalIds: ['zz'] as GoalId[], loanIds: ['zz'] as LoanId[] };
    expect(cleanFilter(filter, accounts, categories, budgets)).toBe(filter);
    expect(cleanFilter(filter, accounts, categories, budgets, [], undefined).goalIds).toEqual([]);
    expect(cleanFilter(filter, accounts, categories, budgets, undefined, []).loanIds).toEqual([]);
  });

  it('returns the same filter when nothing is stale, or while the lists load', () => {
    const filter = { ...EMPTY_FILTER, accountIds: ['a1'] as AccountId[] };
    expect(cleanFilter(filter, accounts, categories, budgets)).toBe(filter);
    const stale = { ...EMPTY_FILTER, accountIds: ['zz'] as AccountId[] };
    expect(cleanFilter(stale, undefined, categories, budgets)).toBe(stale);
  });
});

describe('list session', () => {
  beforeEach(() => {
    window.sessionStorage.clear();
  });

  it('round trips search words and amounts per history key', () => {
    writeSession('k1', { search: 'costco', minAmount: '5', maxAmount: '' });
    expect(readSession('k1')).toEqual({ search: 'costco', minAmount: '5', maxAmount: '' });
    expect(readSession('k2')).toEqual(EMPTY_SESSION);
    expect(readSession(null)).toEqual(EMPTY_SESSION);
  });

  it('removes an empty session and ignores unreadable data', () => {
    writeSession('k1', { search: 'x', minAmount: '', maxAmount: '' });
    writeSession('k1', EMPTY_SESSION);
    expect(window.sessionStorage.getItem('entries-filter:k1')).toBeNull();
    window.sessionStorage.setItem('entries-filter:k3', '{nope');
    expect(readSession('k3')).toEqual(EMPTY_SESSION);
  });
});
