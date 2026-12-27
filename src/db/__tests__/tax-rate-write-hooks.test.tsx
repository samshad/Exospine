import { type TaxRate, type TaxRateId, type TaxRateRecord, utcMillis } from '@/domain';
import { act, renderHook, waitFor } from '@testing-library/react';
import { describe, expect, it } from 'vitest';

import {
  useArchiveTaxRate,
  useCreateTaxRate,
  useUnarchiveTaxRate,
  useUndoArchiveTaxRate,
  useUpdateTaxRate,
} from '../hooks/use-tax-rate-writes';
import { useTaxRates } from '../hooks/use-tax-rates';
import { openBinDatabase } from '../testing/bin-fixture';
import { wrapperFor } from '../testing/query-wrapper';

const hst: TaxRateRecord = {
  id: 'hst' as TaxRateId,
  name: 'Nova Scotia HST',
  label: 'HST',
  rate: 14_000 as TaxRate,
  isDefault: true,
  isArchived: false,
  sortOrder: 0,
  createdAt: utcMillis(1),
  updatedAt: utcMillis(1),
};

describe('Tax Rate write hooks', () => {
  it('each write saves at once and refreshes the rate list', async () => {
    const database = await openBinDatabase();
    const { result } = renderHook(
      () => ({
        rates: useTaxRates(),
        create: useCreateTaxRate(),
        update: useUpdateTaxRate(),
        archive: useArchiveTaxRate(),
        undo: useUndoArchiveTaxRate(),
        unarchive: useUnarchiveTaxRate(),
      }),
      { wrapper: wrapperFor(database) },
    );
    const shown = () => result.current.rates.data?.map((r) => `${r.label}:${String(r.isDefault)}`);
    const archived = () => result.current.rates.data?.[0]?.isArchived;
    await waitFor(() => {
      expect(shown()).toEqual([]);
    });

    await act(() => result.current.create.mutateAsync(hst));
    await waitFor(() => {
      expect(shown()).toEqual(['HST:true']);
    });
    await act(() => result.current.update.mutateAsync({ ...hst, label: 'GST' }));
    await waitFor(() => {
      expect(shown()).toEqual(['GST:true']);
    });
    await act(() => result.current.archive.mutateAsync(hst.id));
    await waitFor(() => {
      expect(archived()).toBe(true);
    });
    await act(() => result.current.undo.mutateAsync({ ...hst, label: 'GST' }));
    await waitFor(() => {
      expect(archived()).toBe(false);
    });
    expect(shown()).toEqual(['GST:true']);
    await act(() => result.current.archive.mutateAsync(hst.id));
    await act(() => result.current.unarchive.mutateAsync(hst.id));
    await waitFor(() => {
      expect(shown()).toEqual(['GST:false']);
    });
    expect(archived()).toBe(false);
  });
});
