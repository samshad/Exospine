import {
  ALL_BOOKS_SCOPE,
  type CategoryId,
  type CivilDate,
  type CurrencyCode,
  EMPTY_FILTER,
  type Entry,
  type EntryStatus,
} from '@/domain';
import { QueryClient } from '@tanstack/react-query';
import { renderHook, waitFor } from '@testing-library/react';
import { afterEach, describe, expect, it } from 'vitest';

import type { DbClient } from '../client/db-client';
import { useFirstPostedOn, useReportPostedSpan } from '../reports';
import { useSummaryTotals } from '../hooks/use-report-reads';
import { startDatabase } from '../startup/start-database';
import { accountStatement } from '../testing/account-fixture';
import { categorySeed, testCategory } from '../testing/catalog-fixtures';
import { fixedOwnership } from '../testing/fake-tabs';
import { createMemoryClient } from '../testing/memory-client';
import { createMemoryStorage } from '../testing/memory-storage';
import { wrapperFor } from '../testing/query-wrapper';
import { entrySeed } from '../testing/seeds';
import { openFakeDrive } from '../testing/fake-drive';
import { createFakeLoginPort } from '../testing/fake-login-port';
import { made, transferHalves } from './overview-fixture';
import { ROWS, SECOND } from './status-filter-dataset';

let writer: DbClient | null = null;
afterEach(async () => {
  await writer?.close();
  writer = null;
});

const day = (text: string) => text as CivilDate;
const cad = 'CAD' as CurrencyCode;

async function startLedger(entries: readonly Entry[]) {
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
  await writer?.transaction([
    ...categorySeed([testCategory({ id: 'cat-groceries' as CategoryId })]),
    accountStatement(SECOND),
    ...entrySeed(entries),
  ]);
  return started.database;
}

const newClient = () => new QueryClient({ defaultOptions: { queries: { retry: false } } });

describe('useSummaryTotals (#384 rules 4 and 5)', () => {
  const waiting = {
    overdue: { from: null, to: day('2026-12-06') },
    dueLater: { from: day('2026-12-07'), to: null },
  };
  const read = async (statuses: readonly EntryStatus[]) => {
    const database = await startLedger(ROWS);
    const filter = { ...EMPTY_FILTER, statuses };
    const { result } = renderHook(
      () => useSummaryTotals({ filter, scope: ALL_BOOKS_SCOPE, waiting }),
      { wrapper: wrapperFor(database, newClient()) },
    );
    await waitFor(() => {
      expect(result.current.data).toBeDefined();
    });
    return result.current.data;
  };

  it('counts only Standard bills as waiting, beside a waiting Transfer and Installment', async () => {
    const data = await read([]);
    expect(data?.realized).toMatchObject([{ income: 0, expense: 2300 }]);
    // Overdue: the 6 dollar bill. Due later: the 7 dollar bill and the 5 dollar bill due 25 Dec.
    expect(data?.overdue).toMatchObject([{ income: 0, expense: 600 }]);
    expect(data?.dueLater).toMatchObject([{ income: 0, expense: 1200 }]);
  });

  it.each([['scheduled'], ['skipped']] as const)('has no Realized total for %s', async (status) => {
    expect((await read([status]))?.realized).toEqual([]);
  });

  it('counts the paid rows alone for Paid + Not paid', async () => {
    expect((await read(['posted', 'scheduled']))?.realized).toMatchObject([{ expense: 2300 }]);
  });
});

/** Earlier than every Standard row: a Loan payment and a Transfer; then a bill paid on 15 Nov. */
const EARLIER: Entry[] = [
  made('old-loan', '2026-11-01', { kind: 'loan-payment', loanId: 'l1' }),
  ...transferHalves('old-move', '2026-11-02'),
  made('old-bill', '2026-11-15', { scheduleKind: 'upcoming' }),
];

const useFirst = () =>
  useFirstPostedOn({
    kind: 'expense',
    currency: cad,
    to: day('2026-12-31'),
    scope: ALL_BOOKS_SCOPE,
  });
const useSpan = () =>
  useReportPostedSpan(
    { ...EMPTY_FILTER, side: 'expense', currencies: [cad], to: day('2026-12-31') },
    { bookIds: null, tax: { kind: 'any' }, taxRate: null },
    true,
  );
const SPAN = { first: '2026-11-01', last: '2026-12-14' };

describe('useFirstPostedOn (#384 rule 4)', () => {
  it('reads Standard Entries only, a paid bill among them', async () => {
    const database = await startLedger([...ROWS, ...EARLIER]);
    const { result } = renderHook(useFirst, { wrapper: wrapperFor(database, newClient()) });
    await waitFor(() => {
      expect(result.current.data).toBe('2026-11-15');
    });
  });

  it('keeps its own answer when it is asked before the Report span', async () => {
    const database = await startLedger([...ROWS, ...EARLIER]);
    const wrapper = wrapperFor(database, newClient());
    const first = renderHook(useFirst, { wrapper });
    await waitFor(() => {
      expect(first.result.current.data).toBe('2026-11-15');
    });
    const span = renderHook(useSpan, { wrapper });
    await waitFor(() => {
      expect(span.result.current.data).toEqual(SPAN);
    });
    expect(first.result.current.data).toBe('2026-11-15');
  });

  it('keeps its own answer when it is asked after the Report span', async () => {
    const database = await startLedger([...ROWS, ...EARLIER]);
    const wrapper = wrapperFor(database, newClient());
    const span = renderHook(useSpan, { wrapper });
    await waitFor(() => {
      expect(span.result.current.data).toEqual(SPAN);
    });
    const first = renderHook(useFirst, { wrapper });
    await waitFor(() => {
      expect(first.result.current.data).toBe('2026-11-15');
    });
    expect(span.result.current.data).toEqual(SPAN);
  });
});
