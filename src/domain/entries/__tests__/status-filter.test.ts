import { describe, expect, it } from 'vitest';
import {
  activeFilterCount,
  DEFAULT_MARKS,
  EMPTY_FILTER,
  filterFromSearch,
  filterToSearch,
  isFilterActive,
  planBulk,
  resetFilter,
  type Entry,
  type EntryFilter,
} from '../..';
import { category, standardEntry } from '../../__tests__/standard-entry-fixtures';
import { acc, must } from './transfer-fixtures';
import { parseEntryId } from '../..';

const of = (over: Partial<EntryFilter>): EntryFilter => ({ ...EMPTY_FILTER, ...over });

describe('the address of paid status and schedule types (#384 rule 7)', () => {
  it('writes each status by its word, and reads it back', () => {
    const filter = of({ statuses: ['posted', 'scheduled', 'skipped'] });
    const text = 'status=paid&status=unpaid&status=skipped';
    expect(filterToSearch(filter)).toBe(text);
    expect(filterFromSearch(text)).toEqual({ statuses: ['posted', 'scheduled', 'skipped'] });
  });

  it('writes the three schedule types, and reads them back', () => {
    const text = 'type=upcoming&type=repeating&type=subscription';
    expect(filterToSearch(of({ types: ['upcoming', 'repeating', 'subscription'] }))).toBe(text);
    expect(filterFromSearch(text)).toEqual({ types: ['upcoming', 'repeating', 'subscription'] });
  });

  it('drops repeats and unknown words', () => {
    const text = 'status=unpaid&status=unpaid&status=scheduled&status=posted&status=due&type=bill';
    expect(filterFromSearch(text)).toEqual({ statuses: ['scheduled'] });
    expect(filterFromSearch('status=nope')).toEqual({});
  });

  it('reads an old link with no status as none chosen', () => {
    expect(filterFromSearch('side=expense&type=normal')).toEqual({
      side: 'expense',
      types: ['normal'],
    });
  });
});

describe('a panel with only a paid status chosen (#384 rule 11)', () => {
  const only = of({ statuses: ['scheduled', 'skipped'] });
  it('counts as one active filter', () => {
    expect(activeFilterCount(only, DEFAULT_MARKS)).toBe(1);
    expect(isFilterActive(only, DEFAULT_MARKS)).toBe(true);
  });
  it('is cleared by Reset', () => {
    expect(resetFilter(only).statuses).toEqual([]);
    expect(isFilterActive(resetFilter(only), DEFAULT_MARKS)).toBe(false);
  });
});

describe('Bulk delete over waiting rows (#384 rule 10)', () => {
  const cash = acc('cash');
  const row = (id: string, over: Partial<Entry>): Entry =>
    standardEntry({ id: must(parseEntryId(id)), accountId: cash.id, ...over });
  const waiting = { status: 'scheduled', scheduleKind: 'repeating' } as const;
  const move = { kind: 'transfer', categoryId: null, transferGroup: 'g', ...waiting } as const;

  it('skips a waiting Installment and takes the rest', () => {
    const rows = [
      row('installment', { ...waiting, kind: 'loan-payment', loanId: 'l1' }),
      row('loan-paid', { kind: 'loan-payment', loanId: 'l1' }),
      row('bill', waiting),
      row('move-out', { ...move, direction: 'outflow' }),
      row('move-in', { ...move, direction: 'inflow' }),
    ];
    const plan = planBulk('delete', rows, {
      accounts: [cash],
      categories: [category('food')],
      pickedKind: null,
    });
    expect(plan.skipped).toEqual([{ reason: 'loan', count: 1 }]);
    expect(plan.eligible.map((e) => e.id).sort()).toEqual([
      'bill',
      'loan-paid',
      'move-in',
      'move-out',
    ]);
  });
});
