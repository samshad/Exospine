import { ALL_BOOKS_SCOPE, type CurrencyCode, EMPTY_FILTER } from '@/domain';
import { act, renderHook, waitFor } from '@testing-library/react';
import { describe, expect, it } from 'vitest';

import { useCsvExport } from '../hooks/use-csv-export';
import { useSaveEntry } from '../hooks/use-entries';
import { useCurrenciesInUse } from '../hooks/use-report-reads';
import { useReportTotals } from '../hooks/use-report-totals';
import { binEntry, openBinDatabase } from '../testing/bin-fixture';
import { wrapperFor } from '../testing/query-wrapper';

describe('Custom Report hooks', () => {
  it('reads the currencies Entries use and refreshes after an Entry is saved; the CSV takes the narrowing', async () => {
    const database = await openBinDatabase();
    const { result } = renderHook(
      () => ({ currencies: useCurrenciesInUse(), save: useSaveEntry(), csv: useCsvExport() }),
      { wrapper: wrapperFor(database) },
    );
    await waitFor(() => {
      expect(result.current.currencies.data).toEqual([]);
    });
    await act(async () => {
      await result.current.save.mutateAsync({
        // No Category, so no Side: the report's narrowing leaves it out.
        entry: binEntry('usd', { currency: 'USD' as CurrencyCode }),
        learned: null,
        next: [],
        isNew: true,
      });
    });
    await waitFor(() => {
      expect(result.current.currencies.data).toEqual(['USD']);
    });
    const plain = await result.current.csv.exportFiltered(EMPTY_FILTER, ALL_BOOKS_SCOPE);
    const narrowed = await result.current.csv.exportFiltered(EMPTY_FILTER, ALL_BOOKS_SCOPE, {
      bookIds: null,
      tax: { kind: 'any' },
      taxRate: null,
    });
    expect([plain.count, narrowed.count]).toEqual([1, 0]);
  });

  it('reads the totals only once enabled (the report waits for its Books)', async () => {
    const database = await openBinDatabase();
    const narrowing = { bookIds: null, tax: { kind: 'any' as const }, taxRate: null };
    const { result, rerender } = renderHook(
      ({ enabled }) => useReportTotals(EMPTY_FILTER, narrowing, enabled),
      { wrapper: wrapperFor(database), initialProps: { enabled: false } },
    );
    expect(result.current.fetchStatus).toBe('idle');
    expect(result.current.data).toBeUndefined();
    rerender({ enabled: true });
    await waitFor(() => {
      expect(result.current.data).toEqual([]);
    });
  });
});
