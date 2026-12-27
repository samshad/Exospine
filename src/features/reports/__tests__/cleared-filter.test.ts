import { ALL_BOOKS_SCOPE, EMPTY_REPORT_FILTER, type ReportFilter } from '@/domain';
import { describe, expect, it } from 'vitest';

import { clearedFilter } from '../model/custom-report-data';

const TAXED: ReportFilter = { ...EMPTY_REPORT_FILTER, tax: { kind: 'with' }, search: 'coffee' };

describe('clearedFilter', () => {
  it('clears the tax choice while Tax is on', () => {
    const cleared = clearedFilter(TAXED, ALL_BOOKS_SCOPE, true);
    expect(cleared.tax).toEqual({ kind: 'any' });
    expect(cleared.search).toBe('');
  });

  it('keeps the hidden tax choice while Tax is off, and clears the rest', () => {
    const cleared = clearedFilter(TAXED, ALL_BOOKS_SCOPE, false);
    expect(cleared.tax).toEqual({ kind: 'with' });
    expect(cleared.search).toBe('');
  });

  it('keeps the period', () => {
    expect(clearedFilter(TAXED, ALL_BOOKS_SCOPE, true).period).toBe(TAXED.period);
  });
});
