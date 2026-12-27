import { describe, expect, it } from 'vitest';
import { minorUnits, parseEntryId, planBulk, type BulkContext, type Entry } from '../..';
import { category, EUR, standardEntry, USD } from '../../__tests__/standard-entry-fixtures';
import { acc, must } from './transfer-fixtures';

const open = acc('open');
const shut = acc('shut', { isClosed: true });
const ctx = (over: Partial<BulkContext> = {}): BulkContext => ({
  accounts: [open, shut],
  categories: [
    category('food', { kind: 'expense' }),
    category('pay', { kind: 'income' }),
    category('refunded', { kind: 'income' }),
  ],
  pickedKind: null,
  ...over,
});
const row = (id: string, over: Partial<Entry> = {}) =>
  standardEntry({ id: must(parseEntryId(id)), accountId: open.id, ...over });
const half = (id: string, group: string, accountId: Entry['accountId']) =>
  row(id, { kind: 'transfer', transferGroup: group, accountId, categoryId: null });
const correction = row('bc', { kind: 'balance-correction', categoryId: null });
const closedRow = row('cl', { accountId: shut.id });
const reasons = (action: Parameters<typeof planBulk>[0], rows: Entry[]) =>
  planBulk(action, rows, ctx()).skipped.map((s) => `${s.reason}:${String(s.count)}`);

describe('planBulk skips', () => {
  const rows = [
    row('a'),
    closedRow,
    correction,
    half('t1', 'g1', open.id),
    half('t2', 'g1', open.id),
  ];

  it('Delete skips only Closed Account rows and keeps both Transfer halves', () => {
    const plan = planBulk('delete', rows, ctx());
    expect(plan.eligible.map((e) => e.id)).toEqual(['a', 'bc', 't1', 't2']);
    expect(plan.skipped).toEqual([{ reason: 'closed', count: 1 }]);
  });

  it('Category and Account skip Transfers and Balance Corrections', () => {
    for (const action of ['category', 'account'] as const) {
      expect(reasons(action, rows)).toEqual(['closed:1', 'transfer:1', 'balance-correction:1']);
      expect(planBulk(action, rows, ctx()).eligible.map((e) => e.id)).toEqual(['a']);
    }
  });

  it('Book skips Transfers and Closed Account rows but takes Balance Corrections', () => {
    const plan = planBulk('book', rows, ctx());
    expect(plan.eligible.map((e) => e.id)).toEqual(['a', 'bc']);
    expect(reasons('book', rows)).toEqual(['closed:1', 'transfer:1']);
  });

  it('Copy acts only on Closed Account Standard Entries', () => {
    const plan = planBulk('copy', rows, ctx());
    expect(plan.eligible.map((e) => e.id)).toEqual(['cl']);
    expect(reasons('copy', rows)).toEqual(['transfer:1', 'balance-correction:1', 'not-closed:1']);
  });

  it('Copy leaves out a skipped and a waiting Entry as not-paid', () => {
    const unpaid = [
      closedRow,
      row('skip', { accountId: shut.id, status: 'skipped' }),
      row('wait', { accountId: shut.id, status: 'scheduled' }),
      row('open-skip', { status: 'skipped' }),
    ];
    expect(planBulk('copy', unpaid, ctx()).eligible.map((e) => e.id)).toEqual(['cl']);
    expect(reasons('copy', unpaid)).toEqual(['not-closed:1', 'not-paid:2']);
  });

  it('counts a Transfer with either half closed as closed, once', () => {
    const pair = [half('t1', 'g', open.id), half('t2', 'g', shut.id)];
    expect(reasons('delete', pair)).toEqual(['closed:1']);
    expect(reasons('book', pair)).toEqual(['closed:1']);
    expect(planBulk('delete', pair, ctx()).eligible).toEqual([]);
    expect(reasons('copy', pair)).toEqual(['transfer:1']);
  });

  it('plural counts and no empty reasons', () => {
    expect(reasons('delete', [row('a')])).toEqual([]);
    expect(reasons('delete', [closedRow, row('cl2', { accountId: shut.id })])).toEqual([
      'closed:2',
    ]);
  });
});

describe('planBulk currencies', () => {
  it('lists the eligible rows currencies once, skipped rows excluded', () => {
    const rows = [
      row('a'),
      row('b', { currency: EUR }),
      row('c'),
      row('d', { currency: EUR, accountId: shut.id }),
    ];
    expect(planBulk('account', rows, ctx()).currencies).toEqual([USD, EUR]);
    expect(planBulk('copy', rows, ctx()).currencies).toEqual([EUR]);
    expect(planBulk('account', [row('a')], ctx()).currencies).toEqual([USD]);
  });
});

describe('planBulk refunds', () => {
  const pick = (kind: 'income' | 'expense') => ctx({ pickedKind: kind });

  it('counts rows whose Kind changes against their Direction', () => {
    const rows = [
      row('a', { categoryId: category('food').id, direction: 'outflow' }),
      row('b', { categoryId: category('food').id, direction: 'inflow' }),
    ];
    expect(planBulk('category', rows, pick('income')).refunds).toBe(1);
    expect(planBulk('category', rows, pick('expense')).refunds).toBe(0);
  });

  it('does not count a zero-amount row as a Refund', () => {
    const zero = row('z', {
      categoryId: category('food').id,
      direction: 'outflow',
      amount: must(minorUnits(0)),
    });
    expect(planBulk('category', [zero], pick('income')).refunds).toBe(0);
  });

  it('does not count a Refund that stays in its Kind', () => {
    const refund = row('r', { categoryId: category('refunded').id, direction: 'outflow' });
    expect(planBulk('category', [refund], pick('income')).refunds).toBe(0);
    expect(planBulk('category', [refund], pick('expense')).refunds).toBe(0);
  });

  it('is zero for other actions and skipped rows', () => {
    const rows = [row('a', { categoryId: category('food').id, direction: 'outflow' })];
    expect(planBulk('book', rows, pick('income')).refunds).toBe(0);
    expect(planBulk('category', [closedRow], pick('income')).refunds).toBe(0);
    expect(planBulk('category', rows, ctx()).refunds).toBe(0);
  });
});
