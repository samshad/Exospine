import { describe, expect, it } from 'vitest';

import {
  type AccountId,
  type CategoryId,
  type CategoryIdRewrite,
  CUSTOM_REPORT_STATE_VERSION,
  type CustomReportState,
  DEFAULT_VIEW_SETTINGS,
  EMPTY_REPORT_FILTER,
  parseAccountId,
  parseBookId,
  parseCategoryId,
  type PairRewrite,
  type RecentlyDeletedItem,
  remapReportState,
  type ReportFilter,
  rewriteBinItemExceptBudget,
} from '../..';
import { must } from '../../entries/__tests__/transfer-fixtures';
import { savedReport, savedReportItem } from '../../recently-deleted/__tests__/fixtures';

const cat = (id: string): CategoryId => must(parseCategoryId(id));
const acc = (id: string): AccountId => must(parseAccountId(id));
const [food, drinks, rent, coffee, tea, cake, snacks] = [
  'food',
  'drinks',
  'rent',
  'coffee',
  'tea',
  'cake',
  'snacks',
].map(cat) as [CategoryId, CategoryId, CategoryId, CategoryId, CategoryId, CategoryId, CategoryId];

const stateOf = (filter: Partial<ReportFilter> = {}): CustomReportState => ({
  version: CUSTOM_REPORT_STATE_VERSION,
  filter: { ...EMPTY_REPORT_FILTER, ...filter },
  view: { ...DEFAULT_VIEW_SETTINGS, groupBy: 'account', thenBy: 'month' },
});

const picks = (s: CustomReportState) => ({
  c: s.filter.categoryIds,
  s: s.filter.subcategoryIds,
  none: s.filter.noSubcategory,
});

const rewrite = (pairRewrite: PairRewrite): CategoryIdRewrite => ({ remaps: [], pairRewrite });
const run = (state: CustomReportState, plan: CategoryIdRewrite) =>
  remapReportState(state, { categories: plan });

/** A Subcategory merge or a Subcategory moved under another main (B3, D35). */
const subInto = (from: CategoryId, main: CategoryId, to: CategoryId) =>
  rewrite({
    match: { column: 'subcategory', id: from },
    to: { categoryId: main, subcategoryId: to },
  });
/** A Level move: Subcategory to main (`from` is its old main). */
const subToMain = (id: CategoryId, from: CategoryId) =>
  rewrite({
    match: { column: 'subcategory', id },
    to: { categoryId: id, subcategoryId: null },
    fromCategoryId: from,
  });
/** A Level move: main to Subcategory under `parent`. */
const mainToSub = (id: CategoryId, parent: CategoryId) =>
  rewrite({
    match: { column: 'category', id },
    to: { categoryId: parent, subcategoryId: id },
    fromCategoryId: null,
  });

describe('a Saved Report in Recently Deleted follows a Category write (rewriteBinItemExceptBudget)', () => {
  const binItem = (filter: Partial<ReportFilter>) => {
    const report = savedReport('r1', 'Mine');
    return savedReportItem({ ...report, state: stateOf(filter) });
  };
  const stateIn = (item: RecentlyDeletedItem | null): CustomReportState | undefined =>
    item?.payload.type === 'saved-report' ? item.payload.report.state : undefined;

  it('a Level move rewrites its filter and keeps the rest of the item', () => {
    const item = binItem({ categoryIds: [food] });
    const next = rewriteBinItemExceptBudget(item, subToMain(coffee, food));
    expect(picks(stateIn(next) ?? stateOf())).toEqual({ c: [food, coffee], s: [], none: false });
    expect(next).toMatchObject({ id: item.id, title: 'Mine', accountIds: [], categoryIds: [] });
  });
  it('a main merge remaps its picks', () => {
    const item = binItem({ categoryIds: [food], subcategoryIds: [coffee] });
    const plan: CategoryIdRewrite = {
      remaps: [{ column: 'category', from: food, to: drinks }],
      pairRewrite: null,
    };
    expect(picks(stateIn(rewriteBinItemExceptBudget(item, plan)) ?? stateOf()).c).toEqual([drinks]);
  });
  it('gives null when nothing in it changes', () => {
    expect(
      rewriteBinItemExceptBudget(binItem({ categoryIds: [rent] }), subToMain(coffee, food)),
    ).toBeNull();
  });
});

describe('remapReportState: Accounts (story 119)', () => {
  const [a, b, c] = [acc('a'), acc('b'), acc('c')] as [AccountId, AccountId, AccountId];
  const remap = { accounts: [{ from: a, to: b }] };

  it('moves the source pick to the target', () => {
    const next = remapReportState(stateOf({ accountIds: [a, c] }), remap);
    expect(next.filter.accountIds).toEqual([b, c]);
  });
  it('keeps one pick when the target was already chosen', () => {
    expect(remapReportState(stateOf({ accountIds: [a, b] }), remap).filter.accountIds).toEqual([b]);
    expect(remapReportState(stateOf({ accountIds: [b, a] }), remap).filter.accountIds).toEqual([b]);
  });
  it('returns the same object when the source was not picked', () => {
    const state = stateOf({ accountIds: [b, c] });
    expect(remapReportState(state, remap)).toBe(state);
    expect(remapReportState(stateOf(), remap)).toBeTruthy();
  });
  it('never changes Books or view settings', () => {
    const state = stateOf({ accountIds: [a], books: ['home', must(parseBookId('book-1'))] });
    const next = remapReportState(state, remap);
    expect(next.filter.books).toBe(state.filter.books);
    expect(next.view).toBe(state.view);
    expect(next.filter.period).toBe(state.filter.period);
  });
});

describe('remapReportState: main Category merge (story 120)', () => {
  const plan: CategoryIdRewrite = {
    remaps: [
      { column: 'category', from: food, to: drinks },
      { column: 'subcategory', from: coffee, to: tea },
    ],
    pairRewrite: null,
  };
  it('remaps categoryIds and subcategoryIds, duplicates removed', () => {
    const next = run(stateOf({ categoryIds: [food, drinks], subcategoryIds: [coffee, tea] }), plan);
    expect(picks(next)).toEqual({ c: [drinks], s: [tea], none: false });
  });
  it('returns the same object when nothing is picked', () => {
    const state = stateOf({ categoryIds: [rent] });
    expect(run(state, plan)).toBe(state);
  });
});

describe('remapReportState: Subcategory merge (B3, D35)', () => {
  it('"Food > Coffee" into "Food > Tea" becomes "Food > Tea"', () => {
    const state = stateOf({ categoryIds: [food], subcategoryIds: [coffee] });
    expect(picks(run(state, subInto(coffee, food, tea)))).toEqual({
      c: [food],
      s: [tea],
      none: false,
    });
  });
  it('into "Drinks > Tea" becomes "Drinks > Tea" when it was the only pick', () => {
    const state = stateOf({ categoryIds: [food], subcategoryIds: [coffee] });
    expect(picks(run(state, subInto(coffee, drinks, tea)))).toEqual({
      c: [drinks],
      s: [tea],
      none: false,
    });
  });
  it('with other Subcategories picked, Tea joins and Drinks is added (wider)', () => {
    const state = stateOf({ categoryIds: [food], subcategoryIds: [coffee, cake] });
    expect(picks(run(state, subInto(coffee, drinks, tea)))).toEqual({
      c: [food, drinks],
      s: [tea, cake],
      none: false,
    });
  });
  it('widens too when "No subcategory" was on', () => {
    const state = stateOf({ categoryIds: [food], subcategoryIds: [coffee], noSubcategory: true });
    expect(picks(run(state, subInto(coffee, drinks, tea)))).toEqual({
      c: [food, drinks],
      s: [tea],
      none: true,
    });
  });
  it('keeps one pick when the target Subcategory was already chosen', () => {
    const state = stateOf({ categoryIds: [food], subcategoryIds: [coffee, tea] });
    expect(picks(run(state, subInto(coffee, food, tea))).s).toEqual([tea]);
  });
  it('a Subcategory moved under another main is the same case with itself as target', () => {
    const state = stateOf({ categoryIds: [food], subcategoryIds: [coffee] });
    expect(picks(run(state, subInto(coffee, drinks, coffee)))).toEqual({
      c: [drinks],
      s: [coffee],
      none: false,
    });
  });
  it('is unchanged when the source was not picked', () => {
    const state = stateOf({ categoryIds: [food], subcategoryIds: [cake] });
    expect(run(state, subInto(coffee, drinks, tea))).toBe(state);
    const plain = stateOf({ categoryIds: [food] });
    expect(run(plain, subInto(coffee, drinks, tea))).toBe(plain);
  });
  it('under "Not these categories" only the id swaps', () => {
    const state = stateOf({
      categoryIds: [food],
      subcategoryIds: [coffee],
      notTheseCategories: true,
    });
    const next = run(state, subInto(coffee, drinks, tea));
    expect(picks(next)).toEqual({ c: [food], s: [tea], none: false });
    expect(next.filter.notTheseCategories).toBe(true);
    const many = stateOf({
      categoryIds: [food],
      subcategoryIds: [coffee, cake],
      notTheseCategories: true,
    });
    expect(picks(run(many, subInto(coffee, drinks, tea)))).toEqual({
      c: [food],
      s: [tea, cake],
      none: false,
    });
  });
});

describe('remapReportState: Level move, Subcategory to main (D26, B5)', () => {
  it('"Food > Coffee" becomes "Coffee"', () => {
    const state = stateOf({ categoryIds: [food], subcategoryIds: [coffee] });
    expect(picks(run(state, subToMain(coffee, food)))).toEqual({ c: [coffee], s: [], none: false });
  });
  it('"Food" becomes "Food" + "Coffee"', () => {
    const state = stateOf({ categoryIds: [food] });
    expect(picks(run(state, subToMain(coffee, food)))).toEqual({
      c: [food, coffee],
      s: [],
      none: false,
    });
  });
  it('"Food > Cake" stays: Coffee rows were never in the report', () => {
    const state = stateOf({ categoryIds: [food], subcategoryIds: [cake] });
    expect(run(state, subToMain(coffee, food))).toBe(state);
  });
  it('"Food > Coffee, Cake" drops Coffee and adds it as a Category', () => {
    const state = stateOf({ categoryIds: [food], subcategoryIds: [coffee, cake] });
    expect(picks(run(state, subToMain(coffee, food)))).toEqual({
      c: [food, coffee],
      s: [cake],
      none: false,
    });
  });
  it('a "Rent" filter stays unchanged', () => {
    const state = stateOf({ categoryIds: [rent] });
    expect(run(state, subToMain(coffee, food))).toBe(state);
    const sidewaysNot = stateOf({ categoryIds: [rent], notTheseCategories: true });
    expect(run(sidewaysNot, subToMain(coffee, food))).toBe(sidewaysNot);
  });
  it('an empty filter stays unchanged', () => {
    const state = stateOf();
    expect(run(state, subToMain(coffee, food))).toBe(state);
  });
  it('under "Not these categories" Coffee joins when its old main was listed', () => {
    const state = stateOf({ categoryIds: [food], notTheseCategories: true });
    const next = run(state, subToMain(coffee, food));
    expect(picks(next)).toEqual({ c: [food, coffee], s: [], none: false });
    expect(next.filter.notTheseCategories).toBe(true);
  });
  it('under "Not these categories" a listed Coffee id is dropped from the Subcategories', () => {
    const state = stateOf({
      categoryIds: [food],
      subcategoryIds: [coffee, cake],
      notTheseCategories: true,
    });
    expect(picks(run(state, subToMain(coffee, food)))).toEqual({
      c: [food, coffee],
      s: [cake],
      none: false,
    });
  });
});

describe('remapReportState: Level move, main to Subcategory (D26, B5)', () => {
  it('"Snacks" becomes "Food > Snacks"', () => {
    const state = stateOf({ categoryIds: [snacks] });
    expect(picks(run(state, mainToSub(snacks, food)))).toEqual({
      c: [food],
      s: [snacks],
      none: false,
    });
  });
  it('"Snacks" + "Rent" becomes "Food" + "Rent"', () => {
    const state = stateOf({ categoryIds: [snacks, rent] });
    expect(picks(run(state, mainToSub(snacks, food))).c).toEqual([food, rent]);
  });
  it('keeps one pick when the new main was already chosen', () => {
    const state = stateOf({ categoryIds: [snacks, food] });
    expect(picks(run(state, mainToSub(snacks, food))).c).toEqual([food]);
  });
  it('a filter without the moved Category stays unchanged', () => {
    const state = stateOf({ categoryIds: [rent] });
    expect(run(state, mainToSub(snacks, food))).toBe(state);
  });
  it('under "Not these categories" the moved id is dropped (its rows come back)', () => {
    const state = stateOf({ categoryIds: [snacks, rent], notTheseCategories: true });
    const next = run(state, mainToSub(snacks, food));
    expect(picks(next)).toEqual({ c: [rent], s: [], none: false });
    expect(next.filter.notTheseCategories).toBe(true);
  });
});
