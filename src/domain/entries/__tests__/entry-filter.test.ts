import { describe, expect, it } from 'vitest';
import {
  activeFilterCount,
  amountBounds,
  createCurrencyRegistry,
  DEFAULT_MARKS,
  EMPTY_FILTER,
  entryHasTax,
  entryMatchesFilter,
  isFilterActive,
  keepTaxedOnly,
  parseAccountId,
  parseCategoryId,
  parseCurrencyCode,
  parseGoalId,
  parseLoanId,
  parseSearch,
  resetFilter,
  withTaxedOnlySetting,
  type Account,
  type BookScope,
  type Category,
  type CurrencyCode,
  type CurrencyInfo,
  type Entry,
  type EntryFilter,
  type EntryFilterContext,
} from '../..';
import { account, category, day, standardEntry } from '../../__tests__/standard-entry-fixtures';
import { budget, budgetId } from '../../budgets/__tests__/budget-fixtures';
import { must } from './transfer-fixtures';

const registry = must(createCurrencyRegistry());
const code = (c: string) => must(parseCurrencyCode(c));
const info = (c: CurrencyCode): CurrencyInfo => must(registry.find(c));
const cat = (id: string) => must(parseCategoryId(id));
const goalId = (id: string) => must(parseGoalId(id));
const loanId = (id: string) => must(parseLoanId(id));
const acct = (id: string) => must(parseAccountId(id));
const BIZ = 'biz' as Entry['bookId'];

const accounts: Account[] = [
  account({ id: acct('cash'), name: 'Cash' }),
  account({ id: acct('chequing'), name: 'Chequing' }),
  account({ id: acct('savings'), name: 'Savings' }),
];
const categories: Category[] = [
  category('food'),
  category('coffee', { parentId: cat('food') }),
  category('lunch', { parentId: cat('food') }),
  category('rent'),
  category('pay', { kind: 'income' }),
];

function ctx(f: EntryFilter, over: Partial<EntryFilterContext> = {}): EntryFilterContext {
  const currencies = [code('USD'), code('JPY')];
  return {
    accounts: new Map(accounts.map((a) => [a.id, a])),
    categories: new Map(categories.map((c) => [c.id, c])),
    scope: { kind: 'all' },
    budgets: [],
    terms: parseSearch(f.search, DEFAULT_MARKS),
    bounds: amountBounds(f.minAmount, f.maxAmount, currencies, info),
    info,
    partner: () => null,
    ...over,
  };
}
const match = (e: Entry, f: Partial<EntryFilter>, over: Partial<EntryFilterContext> = {}) => {
  const filter = { ...EMPTY_FILTER, ...f };
  return entryMatchesFilter(e, filter, ctx(filter, over));
};
const std = (over: Partial<Entry> = {}) => standardEntry({ accountId: acct('cash'), ...over });

describe('counts and reset', () => {
  it('counts panel kinds only', () => {
    expect(activeFilterCount(EMPTY_FILTER, DEFAULT_MARKS)).toBe(0);
    const f: EntryFilter = {
      ...EMPTY_FILTER,
      search: 'x',
      side: 'income',
      from: day('2026-01-01'),
      categoryIds: [cat('food'), cat('rent')],
      minAmount: '5',
      accountIds: [acct('cash')],
      budgetIds: [budgetId('bud1')],
      directions: ['inflow'],
      types: ['transfer'],
      currencies: [code('USD')],
    };
    expect(activeFilterCount(f, DEFAULT_MARKS)).toBe(7);
    expect(activeFilterCount({ ...f, budgetIds: [], noBudget: true }, DEFAULT_MARKS)).toBe(7);
    expect(activeFilterCount({ ...f, budgetIds: [] }, DEFAULT_MARKS)).toBe(6);
  });
  it('counts Goals and Loans as one kind each, "No goal" and "No loan" included', () => {
    const goal = { ...EMPTY_FILTER, goalIds: [goalId('g1')] };
    expect(activeFilterCount(goal, DEFAULT_MARKS)).toBe(1);
    expect(activeFilterCount({ ...goal, goalIds: [], noGoal: true }, DEFAULT_MARKS)).toBe(1);
    expect(
      activeFilterCount({ ...goal, loanIds: [loanId('l1')], noLoan: true }, DEFAULT_MARKS),
    ).toBe(2);
    expect(isFilterActive({ ...EMPTY_FILTER, noLoan: true }, DEFAULT_MARKS)).toBe(true);
    expect(resetFilter({ ...goal, noLoan: true })).toEqual(EMPTY_FILTER);
  });
  it('does not count an Amount bound no currency can read', () => {
    expect(
      activeFilterCount({ ...EMPTY_FILTER, minAmount: '99999999999999999' }, DEFAULT_MARKS),
    ).toBe(0);
    expect(activeFilterCount({ ...EMPTY_FILTER, maxAmount: '1..2' }, DEFAULT_MARKS)).toBe(0);
    expect(activeFilterCount({ ...EMPTY_FILTER, maxAmount: '1,200.50' }, DEFAULT_MARKS)).toBe(1);
  });
  it('counts an Amount bound as the marks of the person read it', () => {
    const min = (minAmount: string) => ({ ...EMPTY_FILTER, minAmount });
    const spaceComma = { thousands: ' ', decimal: ',' };
    const dotComma = { thousands: '.', decimal: ',' };
    expect(activeFilterCount(min('1 234,50'), spaceComma)).toBe(1);
    expect(isFilterActive(min('1 234,50'), spaceComma)).toBe(true);
    expect(activeFilterCount(min('1.000.000'), dotComma)).toBe(1);
    expect(activeFilterCount(min('1,234.50'), spaceComma)).toBe(0);
    expect(isFilterActive(min('1,234.50'), spaceComma)).toBe(false);
  });
  it('counts Not these only when a Category is picked', () => {
    expect(activeFilterCount({ ...EMPTY_FILTER, notTheseCategories: true }, DEFAULT_MARKS)).toBe(0);
    expect(
      activeFilterCount(
        { ...EMPTY_FILTER, categoryIds: [cat('food')], notTheseCategories: true },
        DEFAULT_MARKS,
      ),
    ).toBe(1);
  });
  it('is never active for sort alone', () => {
    expect(isFilterActive({ ...EMPTY_FILTER, sort: 'largest' }, DEFAULT_MARKS)).toBe(false);
    expect(isFilterActive({ ...EMPTY_FILTER, search: 'a' }, DEFAULT_MARKS)).toBe(true);
    expect(isFilterActive({ ...EMPTY_FILTER, side: 'expense' }, DEFAULT_MARKS)).toBe(true);
    expect(isFilterActive({ ...EMPTY_FILTER, from: day('2026-01-01') }, DEFAULT_MARKS)).toBe(true);
    expect(isFilterActive({ ...EMPTY_FILTER, types: ['normal'] }, DEFAULT_MARKS)).toBe(true);
    expect(isFilterActive({ ...EMPTY_FILTER, noBudget: true }, DEFAULT_MARKS)).toBe(true);
    expect(isFilterActive({ ...EMPTY_FILTER, budgetIds: [budgetId('bud1')] }, DEFAULT_MARKS)).toBe(
      true,
    );
  });
  it('resets everything but Sort', () => {
    const f: EntryFilter = {
      ...EMPTY_FILTER,
      search: 'a',
      side: 'income',
      budgetIds: [budgetId('bud1')],
      noBudget: true,
      sort: 'title',
    };
    expect(resetFilter(f)).toEqual({ ...EMPTY_FILTER, sort: 'title' });
  });
});

describe('the Goal, Loan and Loan type filters', () => {
  it('matches a chosen Goal, and "No goal" the Entries with none', () => {
    const linked = std({ goalId: 'g1' });
    expect(match(linked, { goalIds: [goalId('g1')] })).toBe(true);
    expect(match(std({ goalId: 'g2' }), { goalIds: [goalId('g1')] })).toBe(false);
    expect(match(std(), { goalIds: [goalId('g1')] })).toBe(false);
    expect(match(std(), { noGoal: true })).toBe(true);
    expect(match(linked, { noGoal: true })).toBe(false);
    expect(match(linked, { goalIds: [goalId('g1')], noGoal: true })).toBe(true);
    expect(match(std(), { goalIds: [goalId('g1')], noGoal: true })).toBe(true);
  });
  it('matches a chosen Loan, and "No loan" the Entries with none', () => {
    const linked = std({ loanId: 'l1' });
    expect(match(linked, { loanIds: [loanId('l1')] })).toBe(true);
    expect(match(std(), { loanIds: [loanId('l1')] })).toBe(false);
    expect(match(std(), { noLoan: true })).toBe(true);
    expect(match(linked, { noLoan: true })).toBe(false);
    expect(match(std({ goalId: 'g1' }), { noLoan: true, goalIds: [goalId('g2')] })).toBe(false);
  });
  it('lets the type Loan match each of the three loan kinds and nothing else', () => {
    for (const kind of ['loan-principal', 'loan-payment', 'loan-forgiveness'] as const) {
      expect(match(std({ kind }), { types: ['loan'] })).toBe(true);
      expect(match(std({ kind }), { types: ['normal'] })).toBe(false);
      expect(match(std({ kind }), { types: ['normal', 'loan'] })).toBe(true);
    }
    expect(match(std(), { types: ['loan'] })).toBe(false);
    expect(match(std({ kind: 'transfer' }), { types: ['loan'] })).toBe(false);
    expect(match(std({ kind: 'balance-correction' }), { types: ['loan'] })).toBe(false);
  });
});

describe('entryMatchesFilter', () => {
  it('matches everything with an empty filter', () => {
    expect(match(std(), {})).toBe(true);
  });
  it('ANDs across kinds and ORs within one', () => {
    const e = std({ categoryId: cat('food') });
    expect(match(e, { categoryIds: [cat('rent'), cat('food')] })).toBe(true);
    expect(match(e, { categoryIds: [cat('food')], accountIds: [acct('savings')] })).toBe(false);
    expect(match(e, { accountIds: [acct('savings'), acct('cash')], directions: ['outflow'] })).toBe(
      true,
    );
    expect(match(e, { directions: ['inflow'] })).toBe(false);
  });
  it('includes both From and To days', () => {
    const e = std({ occurredOn: day('2026-11-30') });
    expect(match(e, { from: day('2026-11-30'), to: day('2026-11-30') })).toBe(true);
    expect(match(e, { from: day('2026-12-01') })).toBe(false);
    expect(match(e, { to: day('2026-11-29') })).toBe(false);
  });
  it('matches Side by Category Kind, Refunds stay on their Side', () => {
    const refund = std({ categoryId: cat('food'), direction: 'inflow' });
    expect(match(refund, { side: 'expense' })).toBe(true);
    expect(match(refund, { side: 'income' })).toBe(false);
    expect(match(std({ categoryId: cat('pay'), direction: 'inflow' }), { side: 'income' })).toBe(
      true,
    );
    expect(match(std({ categoryId: null }), { side: 'expense' })).toBe(false);
  });
  it('treats Normal as Standard and Transfer as its own', () => {
    const t = std({ kind: 'transfer', categoryId: null });
    expect(match(std(), { types: ['normal'] })).toBe(true);
    expect(match(t, { types: ['normal'] })).toBe(false);
    expect(match(t, { types: ['normal', 'transfer'] })).toBe(true);
    const bc = std({ kind: 'balance-correction' });
    expect(match(bc, { types: ['balance-correction'] })).toBe(true);
    expect(match(std(), { types: ['balance-correction'] })).toBe(false);
  });
  it('handles Not these categories, including no Category', () => {
    const f = { categoryIds: [cat('food')], notTheseCategories: true };
    expect(match(std({ categoryId: cat('food') }), f)).toBe(false);
    expect(match(std({ categoryId: cat('rent') }), f)).toBe(true);
    expect(match(std({ categoryId: null }), f)).toBe(true);
  });
  it('narrows nothing with Not these and no Category picked', () => {
    const f = { notTheseCategories: true };
    expect(match(std({ categoryId: cat('food') }), f)).toBe(true);
    expect(match(std({ categoryId: null }), f)).toBe(true);
  });
  it('narrows only the one picked Category by Subcategory', () => {
    const f = { categoryIds: [cat('food')], subcategoryIds: [cat('coffee')] };
    expect(match(std({ categoryId: cat('food'), subcategoryId: cat('coffee') }), f)).toBe(true);
    expect(match(std({ categoryId: cat('food'), subcategoryId: cat('lunch') }), f)).toBe(false);
    expect(match(std({ categoryId: cat('food'), subcategoryId: null }), f)).toBe(false);
    expect(match(std({ categoryId: cat('rent') }), f)).toBe(false);
  });
  it('matches No subcategory, alone or with chosen ones', () => {
    const f = { categoryIds: [cat('food')], noSubcategory: true };
    expect(match(std({ categoryId: cat('food'), subcategoryId: null }), f)).toBe(true);
    expect(match(std({ categoryId: cat('food'), subcategoryId: cat('coffee') }), f)).toBe(false);
    const both = { ...f, subcategoryIds: [cat('coffee')] };
    expect(match(std({ categoryId: cat('food'), subcategoryId: cat('coffee') }), both)).toBe(true);
    expect(match(std({ categoryId: cat('food'), subcategoryId: cat('lunch') }), both)).toBe(false);
  });
  it('ignores Subcategory choices unless exactly one Category is picked (D8)', () => {
    const lunch = std({ categoryId: cat('food'), subcategoryId: cat('lunch') });
    const two = { categoryIds: [cat('food'), cat('rent')], subcategoryIds: [cat('coffee')] };
    expect(match(lunch, two)).toBe(true);
    expect(match(lunch, { subcategoryIds: [cat('coffee')], noSubcategory: true })).toBe(true);
    const not = { categoryIds: [cat('rent')], notTheseCategories: true, noSubcategory: true };
    expect(match(lunch, not)).toBe(true);
  });
  it('reads a missing Book as Home', () => {
    const home: BookScope = { kind: 'one', bookId: 'home' as Entry['bookId'] };
    const noBook = std({ bookId: null as unknown as Entry['bookId'] });
    expect(match(noBook, {}, { scope: home })).toBe(true);
    expect(match(std({ bookId: BIZ }), {}, { scope: home })).toBe(false);
    expect(match(std({ bookId: BIZ }), {}, { scope: { kind: 'one', bookId: BIZ } })).toBe(true);
    expect(match(std({ bookId: BIZ }), {}, { scope: { kind: 'all-except', bookId: BIZ } })).toBe(
      false,
    );
  });
  it('applies amount bounds in each Entry currency', () => {
    const f = { minAmount: '10', maxAmount: '50' };
    expect(match(std({ amount: 1000 as Entry['amount'] }), f)).toBe(true);
    expect(match(std({ amount: 5000 as Entry['amount'] }), f)).toBe(true);
    expect(match(std({ amount: 5001 as Entry['amount'] }), f)).toBe(false);
    const yen = std({ currency: code('JPY'), amount: 30 as Entry['amount'] });
    expect(match(yen, f)).toBe(true);
    expect(match(std({ amount: 999 as Entry['amount'] }), f)).toBe(false);
    expect(match(std({ amount: 1 as Entry['amount'] }), { minAmount: 'bad' })).toBe(true);
  });
  it('filters by Currency', () => {
    expect(match(std(), { currencies: [code('JPY')] })).toBe(false);
    expect(match(std(), { currencies: [code('JPY'), code('USD')] })).toBe(true);
  });
});

describe('"Taxed only"', () => {
  const zeroRate = std({ taxRate: 0 as Entry['taxRate'] });
  const typedTax = std({ taxAmount: 50 as Entry['taxAmount'] });
  const untaxed = std();
  const on = { ...EMPTY_FILTER, taxedOnly: true };

  it('keeps a rate of 0 or a typed amount, and leaves out an Entry with neither', () => {
    expect(match(zeroRate, { taxedOnly: true })).toBe(true);
    expect(match(typedTax, { taxedOnly: true })).toBe(true);
    expect(match(untaxed, { taxedOnly: true })).toBe(false);
    expect(match(untaxed, {})).toBe(true);
    expect([zeroRate, typedTax, untaxed].map(entryHasTax)).toEqual([true, true, false]);
  });
  it('counts as one kind, and Reset clears it', () => {
    expect(activeFilterCount(on, DEFAULT_MARKS)).toBe(1);
    expect(activeFilterCount({ ...on, currencies: [code('USD')] }, DEFAULT_MARKS)).toBe(2);
    expect(isFilterActive(on, DEFAULT_MARKS)).toBe(true);
    expect(resetFilter({ ...on, sort: 'title' })).toEqual({ ...EMPTY_FILTER, sort: 'title' });
  });
  it('is dropped on read while Tax is off, and handed back as given while it is on', () => {
    expect(withTaxedOnlySetting(on, true)).toBe(on);
    expect(withTaxedOnlySetting(on, false)).toEqual(EMPTY_FILTER);
    expect(withTaxedOnlySetting(EMPTY_FILTER, false)).toBe(EMPTY_FILTER);
  });
  it('keeps the stored choice on write while Tax is off, whatever the write says', () => {
    const next: EntryFilter = { ...EMPTY_FILTER, currencies: [code('USD')] };
    expect(keepTaxedOnly(next, on, true)).toBe(next);
    expect(keepTaxedOnly(next, on, false)).toEqual({ ...next, taxedOnly: true });
    expect(keepTaxedOnly(on, EMPTY_FILTER, false)).toEqual(EMPTY_FILTER);
  });
});

describe('search', () => {
  const lunch = std({ title: 'Café Lunch', note: 'with Ana', categoryId: cat('food') });
  it('matches title, note, Account and Category names, folded', () => {
    expect(match(lunch, { search: 'cafe' })).toBe(true);
    expect(match(lunch, { search: 'ANA' })).toBe(true);
    expect(match(lunch, { search: 'cash' })).toBe(true);
    expect(match(lunch, { search: 'food' })).toBe(true);
    expect(
      match(std({ categoryId: cat('food'), subcategoryId: cat('coffee') }), { search: 'coffee' }),
    ).toBe(true);
    expect(match(lunch, { search: 'dinner' })).toBe(false);
  });
  it('finds a stored title or note that holds the joiner of a shown amount', () => {
    const amount = 1000 as Entry['amount'];
    const held = 'Refund \u2212\u2060$12.50';
    const search = 'Refund \u2212$12.50';
    expect(match(std({ title: held, amount }), { search })).toBe(true);
    expect(match(std({ title: 'x', note: held, amount }), { search })).toBe(true);
    expect(match(std({ title: 'x', amount }), { search })).toBe(false);
  });
  it('ANDs words and ORs with ||', () => {
    expect(match(lunch, { search: 'cafe ana' })).toBe(true);
    expect(match(lunch, { search: 'cafe dinner' })).toBe(false);
    expect(match(lunch, { search: 'dinner || ana' })).toBe(true);
  });
  it('matches an amount by its range, not as text of the stored integer', () => {
    const e = std({ title: 'x', amount: 1250 as Entry['amount'] });
    expect(match(e, { search: '12.50' })).toBe(true);
    expect(match(e, { search: '12' })).toBe(true);
    expect(match(std({ title: 'x', amount: 12500 as Entry['amount'] }), { search: '12.50' })).toBe(
      false,
    );
    expect(match(std({ title: 'x', amount: 125000 as Entry['amount'] }), { search: '12.50' })).toBe(
      false,
    );
  });
  it('matches a date and a year', () => {
    const e = std({ title: 'x', occurredOn: day('2026-03-10') });
    expect(match(e, { search: 'march 10 2026' })).toBe(true);
    expect(match(e, { search: '2026-03-10' })).toBe(true);
    expect(match(e, { search: '2026' })).toBe(true);
    expect(match(e, { search: '2025' })).toBe(false);
  });
  it('matches a Transfer half through its partner, other filters judge the half (D9)', () => {
    const out = std({
      title: 'Move',
      kind: 'transfer',
      categoryId: null,
      accountId: acct('chequing'),
    });
    const inn = std({
      title: 'Move',
      kind: 'transfer',
      categoryId: null,
      accountId: acct('savings'),
      direction: 'inflow',
    });
    const partner = (e: Entry) => (e === out ? inn : e === inn ? out : null);
    expect(match(out, { search: 'savings' }, { partner })).toBe(true);
    expect(match(out, { search: 'savings' })).toBe(false);
    expect(match(inn, { search: 'chequing' }, { partner })).toBe(true);
    expect(match(out, { search: 'savings', accountIds: [acct('savings')] }, { partner })).toBe(
      false,
    );
  });
});

describe('the Budget filter', () => {
  const groceries = budget({ id: budgetId('bud1'), includedCategoryIds: [cat('food')] });
  const rent = budget({
    id: budgetId('bud2'),
    includedCategoryIds: [cat('rent')],
    startDate: day('2026-12-01'),
    endDate: day('2026-12-31'),
  });
  const budgets = [groceries, rent];
  const onFood = std({ categoryId: cat('food') });
  const onRent = std({ categoryId: cat('rent'), occurredOn: day('2026-12-10') });

  it('matches the Entries a chosen Budget counts, and ORs several Budgets', () => {
    expect(match(onFood, { budgetIds: [groceries.id] }, { budgets })).toBe(true);
    expect(match(onRent, { budgetIds: [groceries.id] }, { budgets })).toBe(false);
    expect(match(onRent, { budgetIds: [groceries.id, rent.id] }, { budgets })).toBe(true);
  });
  it('counts Posted and Scheduled Entries alike', () => {
    expect(
      match({ ...onFood, status: 'scheduled' }, { budgetIds: [groceries.id] }, { budgets }),
    ).toBe(true);
    expect(
      match({ ...onFood, status: 'skipped' }, { budgetIds: [groceries.id] }, { budgets }),
    ).toBe(false);
  });
  it('spans the whole Budget, not one period, and stops at its end date', () => {
    const early = std({ categoryId: cat('rent'), occurredOn: day('2026-11-30') });
    const late = std({ categoryId: cat('rent'), occurredOn: day('2027-01-01') });
    expect(match(early, { budgetIds: [rent.id] }, { budgets })).toBe(false);
    expect(match(late, { budgetIds: [rent.id] }, { budgets })).toBe(false);
    const far = std({ categoryId: cat('food'), occurredOn: day('2030-05-05') });
    expect(match(far, { budgetIds: [groceries.id] }, { budgets })).toBe(true);
  });
  it('"No budget" keeps the Entries no Budget counts', () => {
    expect(match(onFood, { noBudget: true }, { budgets })).toBe(false);
    expect(
      match(std({ categoryId: cat('pay'), direction: 'inflow' }), { noBudget: true }, { budgets }),
    ).toBe(true);
    expect(match(onFood, { noBudget: true }, { budgets: [] })).toBe(true);
    expect(match(onRent, { budgetIds: [groceries.id], noBudget: true }, { budgets })).toBe(false);
    expect(
      match(
        std({ categoryId: cat('pay'), direction: 'inflow' }),
        { budgetIds: [groceries.id], noBudget: true },
        { budgets },
      ),
    ).toBe(true);
  });
  it('matches nothing for a Budget that is not in the list', () => {
    expect(match(onFood, { budgetIds: [budgetId('gone')] }, { budgets })).toBe(false);
  });
});
