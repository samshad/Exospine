import { currencyRegistry } from '@/components/domain';
import { testAccount, testBook, testCategory } from '@/db/testing';
import {
  type AccountId,
  type BookId,
  type CategoryId,
  type CivilDate,
  type CurrencyCode,
  DEFAULT_MARKS,
  type EntryId,
  type MinorUnits,
  SERIES_PERIOD_CAP,
  type UtcMillis,
} from '@/domain';
import { describe, expect, it } from 'vitest';

import {
  type ContributionContext,
  contributionRows,
  contributionView,
  countFieldText,
  newContributionForm,
} from '../model/contribution-form';

const info = (() => {
  const found = currencyRegistry.find('CAD' as CurrencyCode);
  if (!found.ok) throw new Error('CAD missing');
  return found.value;
})();
const TODAY = '2026-12-12' as CivilDate;
const acc = (id: string, extra = {}) => testAccount({ id: id as AccountId, name: id, ...extra });
const income = testCategory({ id: 'inc' as CategoryId, name: 'Salary', kind: 'income' });

function ctx(over: Partial<ContributionContext> = {}): ContributionContext {
  return {
    currency: 'CAD' as CurrencyCode,
    accounts: [acc('a', { isDefault: true }), acc('b')],
    categories: [income],
    info,
    marks: DEFAULT_MARKS,
    remaining: 100000 as MinorUnits,
    ...over,
  };
}
const form = (over = {}) => ({ ...newContributionForm(TODAY), amountText: '100', ...over });
const ids = {
  ids: ['e1', 'e2'] as EntryId[],
  nextIds: ['n1', 'n2'] as EntryId[],
  group: 'g',
  nextGroup: 'ng',
};

describe('countFieldText (count bounds)', () => {
  it('keeps digits only, drops leading zeros and clamps to the series cap', () => {
    expect(countFieldText('1a2')).toBe('12');
    expect(countFieldText('0')).toBe('');
    expect(countFieldText('007')).toBe('7');
    expect(countFieldText('99999')).toBe(String(SERIES_PERIOD_CAP));
  });
});

describe('contributionView', () => {
  it('needs From and To in a Transfer, and a Category in Income', () => {
    expect(contributionView(form(), ctx()).canSave).toBe(false);
    expect(contributionView(form({ toId: 'b' }), ctx()).canSave).toBe(true);
    expect(contributionView(form({ mode: 'income' }), ctx()).canSave).toBe(false);
    expect(contributionView(form({ mode: 'income', categoryId: 'inc' }), ctx()).canSave).toBe(true);
  });

  it('turns Save off for a zero amount, a zero count and a count past the cap', () => {
    const ok = form({ toId: 'b' });
    expect(contributionView({ ...ok, amountText: '0' }, ctx()).canSave).toBe(false);
    expect(contributionView({ ...ok, amountText: '' }, ctx()).canSave).toBe(false);
    const split = { ...ok, work: 'split' as const };
    expect(contributionView({ ...split, countText: '' }, ctx()).canSave).toBe(false);
    expect(contributionView({ ...split, countText: '3' }, ctx()).canSave).toBe(true);
    expect(contributionView({ ...split, countText: '3661' }, ctx()).canSave).toBe(false);
  });

  it('offers only open Accounts in the Goal currency and never counts a closed one', () => {
    const accounts = [acc('a'), acc('b', { isClosed: true }), acc('c', { currency: 'EUR' })];
    const view = contributionView(form({ toId: 'b' }), ctx({ accounts }));
    expect(view.offered.map((a) => a.id)).toEqual(['a']);
    expect(view.from?.id).toBe('a');
    expect(view.targets).toEqual([]);
    expect(view.canSave).toBe(false);
  });

  it('is not savable with no open Account', () => {
    const view = contributionView(
      form({ mode: 'income', categoryId: 'inc' }),
      ctx({ accounts: [] }),
    );
    expect(view.offered).toEqual([]);
    expect(view.canSave).toBe(false);
  });

  it('ignores a chosen Category that is no longer an income choice', () => {
    const view = contributionView(form({ mode: 'income', categoryId: 'gone' }), ctx());
    expect(view.categoryId).toBeNull();
  });

  it('is not savable once the Goal is reached', () => {
    const view = contributionView(form({ toId: 'b' }), ctx({ remaining: 0 as MinorUnits }));
    expect(view.canSave).toBe(false);
  });
});

describe('contributionRows', () => {
  const build = (f: ReturnType<typeof form>, c = ctx(), books = [testBook()]) => {
    const view = contributionView(f, c);
    return contributionRows(f, view, {
      goalName: 'Trip',
      books,
      today: TODAY,
      now: 1 as UtcMillis,
      ...ids,
    });
  };

  it('writes two Repeating halves for a Transfer, From first, ending on the last occurrence', () => {
    const built = build(form({ toId: 'b', repeat: 'monthly' }));
    expect(built?.rows).toHaveLength(2);
    expect(built?.rows[0]?.accountId).toBe('a');
    expect(built?.rows[1]?.accountId).toBe('b');
    expect(built?.rows[0]?.direction).toBe('outflow');
    expect(built?.rows[1]?.direction).toBe('inflow');
    expect(built?.rows[0]?.amount).toBe(10000);
    expect(built?.rows[0]?.repeatUnit).toBe('monthly');
    expect(built?.rows[0]?.title).toBe('Trip');
  });

  it('still saves from an Account whose own Book is archived, in Home', () => {
    const old = testBook({ id: 'old' as BookId, isArchived: true });
    const accounts = [acc('a', { isDefault: true, defaultBookId: old.id }), acc('b')];
    const books = [testBook(), old];
    const transfer = build(form({ toId: 'b' }), ctx({ accounts }), books);
    expect(transfer?.rows.map((row) => row.bookId)).toEqual(['home', 'home']);
    const income = build(form({ mode: 'income', categoryId: 'inc' }), ctx({ accounts }), books);
    expect(income?.rows.map((row) => row.bookId)).toEqual(['home']);
  });

  it('writes one inflow Entry in the Category for Income', () => {
    const built = build(form({ mode: 'income', categoryId: 'inc' }));
    expect(built?.rows).toHaveLength(1);
    expect(built?.rows[0]).toMatchObject({ direction: 'inflow', categoryId: 'inc', amount: 10000 });
  });

  it('writes nothing when the form cannot be saved', () => {
    expect(build(form())).toBeNull();
  });
});
