import {
  ALL_TIME,
  type CivilDate,
  type CurrencyCode,
  DEFAULT_VIEW_SETTINGS,
  EMPTY_REPORT_FILTER,
  type ReportTotals,
  zeroTotals,
} from '@/domain';
import { renderHook } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import { useCompare } from '../hooks/use-compare';

interface Side {
  data: ReportTotals[] | undefined;
  isSuccess: boolean;
}
const sides = vi.hoisted(() => ({ list: [] as Side[] }));
vi.mock('@/db', () => ({
  reportNarrowing: () => ({}),
  useMainCurrency: () => ({ data: 'USD', isSuccess: true, isError: false }),
  useRecentlyDeleted: () => ({ data: [] }),
  useReportTotals: () => sides.list.shift(),
}));

const USD = 'USD' as CurrencyCode;
const TOTALS = [{ ...zeroTotals(USD), income: 5000, net: 5000 }];
const read: Side = { data: TOTALS, isSuccess: true };
const today = '2026-12-21' as CivilDate;

const compare = (a: Side, b: Side) => {
  sides.list = [a, b];
  return renderHook(() =>
    useCompare({
      effective: EMPTY_REPORT_FILTER,
      resolved: ALL_TIME,
      books: [],
      settings: { ...DEFAULT_VIEW_SETTINGS, view: 'compare' },
      taxOn: false,
      today,
      periodCtx: { weekStart: 1, cycleStartDay: 1 },
      enabled: true,
    }),
  ).result.current;
};

describe('useCompare file rows', () => {
  beforeEach(() => {
    sides.list = [];
  });

  it('writes rows once both sides are read', () => {
    expect(compare(read, read).csvRows).not.toBeNull();
  });

  it.each([
    ['still loading', { data: undefined, isSuccess: false }],
    ['failed after an earlier read', { data: TOTALS, isSuccess: false }],
  ])('writes no rows while side B is %s, and is not empty', (_name, b) => {
    const result = compare(read, b);
    expect(result.csvRows).toBeNull();
    expect(result.empty).toBe(false);
  });
});
