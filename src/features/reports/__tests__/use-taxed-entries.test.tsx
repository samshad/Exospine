import { testEntry } from '@/db/testing/entry-fixture';
import {
  type Book,
  type BookId,
  type Category,
  type CategoryId,
  EMPTY_FILTER,
  type Entry,
  type EntryId,
  type MinorUnits,
  type TaxBookPick,
  type TaxRate,
} from '@/domain';
import { moneyText } from '@/test/money-text';
import { renderHook } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import { useTaxedEntries } from '../hooks/use-taxed-entries';

interface Db {
  entries: Record<string, unknown>;
  count: Record<string, unknown>;
  calls: unknown[][];
  countCalls: unknown[][];
}
const db = vi.hoisted((): Db => ({
  entries: {},
  count: {},
  calls: [],
  countCalls: [],
}));
vi.mock('@/db', () => ({
  useFilteredEntries: (...args: unknown[]) => {
    db.calls.push(args);
    return db.entries;
  },
}));
vi.mock('@/db/reports', async (importOriginal) => ({
  ...(await importOriginal<object>()),
  useFilteredCount: (...args: unknown[]) => {
    db.countCalls.push(args);
    return db.count;
  },
}));

const BIZ: Book = {
  id: 'biz' as BookId,
  name: 'Studio',
  kind: 'business',
  colour: null,
  icon: null,
  sortOrder: 1,
  isDefault: false,
  isArchived: false,
};

const category = (id: string, name: string, kind: Category['kind'], parentId: string | null) =>
  ({
    id: id as CategoryId,
    name,
    kind,
    parentId: parentId as CategoryId | null,
    colour: null,
    icon: null,
    emoji: null,
    sortOrder: 0,
    isArchived: false,
  }) satisfies Category;

const CATEGORIES = [
  category('food', 'Food', 'expense', null),
  category('coffee', 'Coffee', 'expense', 'food'),
  category('work', 'Work', 'income', null),
];

const entry = (id: string, overrides: Partial<Entry>): Entry =>
  testEntry({
    id: id as EntryId,
    amount: 11300 as MinorUnits,
    taxRate: 13000 as TaxRate,
    taxAmount: 1300 as MinorUnits,
    ...overrides,
  });

const ENTRIES = [
  entry('a', { categoryId: 'food' as CategoryId, subcategoryId: 'coffee' as CategoryId }),
  entry('b', { categoryId: 'food' as CategoryId, direction: 'inflow' }),
  entry('c', { categoryId: 'work' as CategoryId, direction: 'inflow', title: 'Invoice' }),
];

const fetchNextPage = vi.fn();
const refetch = () => Promise.resolve();

const entriesRead = (more: Record<string, unknown> = {}) => ({
  data: { pages: [{ entries: ENTRIES.slice(0, 2) }, { entries: ENTRIES.slice(2) }] },
  isSuccess: true,
  isError: false,
  hasNextPage: false,
  isFetching: false,
  isFetchNextPageError: false,
  fetchNextPage,
  refetch,
  ...more,
});
const countRead = (data: number | undefined) => ({
  data,
  isSuccess: data !== undefined,
  isError: false,
  refetch,
});

const read = (pick: TaxBookPick | null = 'all', enabled = true) =>
  renderHook(() =>
    useTaxedEntries({
      filter: EMPTY_FILTER,
      pick,
      books: [BIZ],
      categories: CATEGORIES,
      enabled,
    }),
  ).result.current;

describe('useTaxedEntries', () => {
  beforeEach(() => {
    db.entries = entriesRead();
    db.count = countRead(3);
    db.calls = [];
    db.countCalls = [];
    fetchNextPage.mockClear();
  });

  it('reads the taxed Entries and their count with one narrowing', () => {
    read('business');
    const [filter, scope, enabled, narrowing] = db.calls[0] ?? [];
    expect([filter, scope, enabled]).toEqual([EMPTY_FILTER, { kind: 'all' }, true]);
    expect(narrowing).toMatchObject({ bookIds: ['biz'], tax: { kind: 'with' } });
    expect(db.countCalls[0]).toEqual(db.calls[0]);
  });

  it('keeps the read order and names each row', () => {
    const { list } = read();
    expect(list?.countText).toBe('3 entries');
    expect(
      list?.rows.map((row) => [row.id, row.title, row.refundBadge, row.taxWord, row.tax]),
    ).toEqual([
      ['a', 'Food \u203a Coffee', null, 'Tax paid', '$13.00 CAD'],
      ['b', 'Food', 'Purchase refund', 'Tax paid', moneyText('\u2212$13.00 CAD')],
      ['c', 'Invoice', null, 'Tax collected', '$13.00 CAD'],
    ]);
  });

  it('hands both reads to the page', () => {
    expect(read().reads).toEqual([db.entries, db.count]);
  });

  it('hands over no read and reads nothing while switched off', () => {
    const off = read('all', false);
    expect(off.reads).toEqual([]);
    expect(db.calls[0]?.[2]).toBe(false);
    expect(db.countCalls[0]?.[2]).toBe(false);
  });

  it('reads nothing until a Book is picked', () => {
    expect(read(null).reads).toEqual([]);
    expect(db.calls[0]?.[2]).toBe(false);
  });

  it.each([
    ['the Entries load', () => (db.entries = entriesRead({ data: undefined }))],
    ['the count loads', () => (db.count = countRead(undefined))],
    ['nothing is taxed', () => (db.count = countRead(0))],
  ])('draws no list while %s', (_name, arrange) => {
    arrange();
    expect(read().list).toBeNull();
  });

  it('asks for the next page once, and not while anything is being read', () => {
    db.entries = entriesRead({ hasNextPage: true });
    const { list } = read();
    expect(list?.hasMore).toBe(true);
    list?.onMore();
    expect(fetchNextPage).toHaveBeenCalledTimes(1);
    db.entries = entriesRead({ hasNextPage: true, isFetching: true });
    read().list?.onMore();
    expect(fetchNextPage).toHaveBeenCalledTimes(1);
  });
});
