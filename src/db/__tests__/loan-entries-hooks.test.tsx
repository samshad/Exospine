import { type Loan, type LoanId, utcMillis, type EntryId } from '@/domain';
import { QueryClient } from '@tanstack/react-query';
import { act, renderHook, waitFor } from '@testing-library/react';
import { describe, expect, it } from 'vitest';

import type { DbClient } from '../client/db-client';
import { useLoanEntries, useLoanEntryCount } from '../hooks/use-loans';
import { usePayLoan } from '../hooks/use-loan-actions';
import { createLoanStatements } from '../repositories/loan-writes-repository';
import { startDatabase } from '../startup/start-database';
import { fixedOwnership } from '../testing/fake-tabs';
import { testLoan } from '../testing/loan-fixture';
import { createMemoryClient } from '../testing/memory-client';
import { createMemoryStorage } from '../testing/memory-storage';
import { wrapperFor } from '../testing/query-wrapper';
import { openFakeDrive } from '../testing/fake-drive';
import { createFakeLoginPort } from '../testing/fake-login-port';
import { date, INSTALLMENTS } from './loan-action-setup';

const LOAN = 'loan-1' as LoanId;
let writer: DbClient | null = null;

describe('Loan entries hook', () => {
  it('lists the Loan rows and refreshes after a payment is saved (story 82)', async () => {
    let n = 0;
    const started = await startDatabase({
      checkSupport: () => Promise.resolve({ ok: true, value: true }),
      ownership: fixedOwnership(),
      openClient: async () => {
        writer = await createMemoryClient();
        return writer;
      },
      requestPersistence: () => Promise.resolve(),
      storage: createMemoryStorage(),
      login: createFakeLoginPort(),
      drive: openFakeDrive,
    });
    if (started.kind !== 'ready') throw new Error('database did not start');
    const loan: Loan = testLoan(INSTALLMENTS);
    await writer?.transaction(
      createLoanStatements(
        loan,
        date('2026-12-01'),
        () => `s${String((n += 1))}` as EntryId,
        utcMillis(1),
      ),
    );
    const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    const { result } = renderHook(
      () => ({ page: useLoanEntries(LOAN), count: useLoanEntryCount(LOAN), pay: usePayLoan() }),
      {
        wrapper: wrapperFor(started.database, queryClient),
      },
    );
    await waitFor(() => {
      expect(result.current.page.data?.pages[0]?.entries).toHaveLength(5);
      expect(result.current.count.data).toBe(5);
    });
    const today = date('2026-12-19');
    // The dialog names the soonest Installment, which goes as the payment row arrives.
    const soonest = result.current.page.data?.pages[0]?.entries
      .filter((row) => row.status === 'scheduled')
      .sort((a, b) => a.occurredOn.localeCompare(b.occurredOn))[0];
    await act(async () => {
      await result.current.pay.mutateAsync({
        loanId: LOAN,
        seen: null,
        amount: 10000,
        date: today,
        today,
        accountId: null,
        paying: soonest?.id ?? null,
      });
    });
    await waitFor(() => {
      const entries = result.current.page.data?.pages[0]?.entries;
      expect(entries).toHaveLength(5);
      expect(entries?.map((row) => row.id)).not.toContain(soonest?.id);
      expect(
        entries?.filter((row) => row.status === 'posted' && row.amount === 10000),
      ).toHaveLength(1);
      expect(result.current.count.data).toBe(5);
    });
  });
});
