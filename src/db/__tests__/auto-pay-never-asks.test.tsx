import { bookSeed, entrySeed, testBook, testEntry, testLoan, wrapperFor } from '@/db/testing';
import {
  type BookId,
  type CategoryId,
  type CivilDate,
  type EntryId,
  type LoanId,
  utcMillis,
} from '@/domain';
import { act, renderHook } from '@testing-library/react';
import { describe, expect, it } from 'vitest';

import { useAutoPayRun } from '../hooks/use-auto-pay-run';
import { createLoanStatements } from '../repositories/loan-writes-repository';
import { setAutoPaySettingStatement } from '../repositories/settings-repository';
import { openBinDatabase } from '../testing/bin-fixture';
import { taxFilingStatement, testTaxFiling } from '../testing/tax-filing-fixture';

const day = (value: string) => value as CivilDate;
const SHOP = testBook({ id: 'shop' as BookId, name: 'Shop' });

describe('auto-pay never asks about a filed return (story 115)', () => {
  it('pays a late bill and a late Installment in a filed period, with no provider', async () => {
    const database = await openBinDatabase();
    let count = 0;
    const loan = createLoanStatements(
      testLoan({
        id: 'l1' as LoanId,
        bookId: SHOP.id,
        direction: 'borrowed',
        planKind: 'installments',
        installmentCount: 2,
        intervalCount: 1,
        intervalUnit: 'monthly',
        firstDueDate: day('2026-12-05'),
        countedCategoryId: 'cat-transport' as CategoryId,
      }),
      day('2026-11-01'),
      () => `i${String((count += 1))}` as EntryId,
      utcMillis(1),
    );
    const bill = testEntry({
      id: 'bill' as EntryId,
      bookId: SHOP.id,
      status: 'scheduled',
      scheduleKind: 'upcoming',
      occurredOn: day('2026-12-05'),
      dueOn: day('2026-12-05'),
    });
    const seeded = await database.tracker.write('entry:seed-rows', [
      ...bookSeed([SHOP]),
      ...loan,
      ...entrySeed([bill]),
      setAutoPaySettingStatement('upcoming', true, utcMillis(1)),
      taxFilingStatement(
        testTaxFiling('dec', { periodStart: day('2026-12-01'), periodEnd: day('2026-12-31') }),
      ),
    ]);
    expect(seeded.saved).toBe(true);
    const { result } = renderHook(() => useAutoPayRun(), { wrapper: wrapperFor(database) });
    const run = await act(() => result.current.mutateAsync({ today: day('2026-12-10') }));
    expect(run.paid).toBe(2);
    const waiting = await database.client.query(
      "SELECT id FROM entries WHERE status = 'scheduled' AND due_on <= '2026-12-10'",
    );
    expect(waiting).toEqual([]);
  });
});
