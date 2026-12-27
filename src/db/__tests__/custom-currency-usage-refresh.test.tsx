import { type Account, type AccountId, type CurrencyCode, parseCurrencyCode } from '@/domain';
import { act, renderHook, waitFor } from '@testing-library/react';
import { describe, expect, it } from 'vitest';

import { useCreateAccount, useCustomCurrencyUsage } from '../index';
import { openBinDatabase } from '../testing/bin-fixture';
import { wrapperFor } from '../testing/query-wrapper';

describe('custom currency usage refresh', () => {
  it('refreshes the usage count after an Account write, without a reload', async () => {
    const database = await openBinDatabase();
    const wrapper = wrapperFor(database);
    const code = parseCurrencyCode('XYZ');
    if (!code.ok) throw new Error('bad code');
    const account: Account = {
      id: 'a1' as AccountId,
      name: 'Vault',
      type: 'checking',
      last4: null,
      currency: 'XYZ' as CurrencyCode,
      defaultBookId: null,
      colour: null,
      sortOrder: 0,
      isDefault: false,
      isClosed: false,
    };

    const usage = renderHook(() => useCustomCurrencyUsage(code.value), { wrapper });
    await waitFor(() => {
      expect(usage.result.current.data).toBe(0);
    });
    const create = renderHook(() => useCreateAccount(), { wrapper });
    await act(() => create.result.current.mutateAsync({ account, starting: null }));
    await waitFor(() => {
      expect(usage.result.current.data).toBe(1);
    });
  });
});
