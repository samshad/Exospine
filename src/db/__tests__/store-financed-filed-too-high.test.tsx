import type { CivilDate, EntryId } from '@/domain';
import { act, renderHook } from '@testing-library/react';
import { createElement } from 'react';
import { expect, it } from 'vitest';

import { FiledQuestionProvider } from '../hooks/filed-question-port';
import { useBulkDelete } from '../hooks/use-bulk-writes';
import type { SelectionRow } from '../repositories/selection-rows';
import { getEntry } from '../repositories/entries-repository';
import { wrapperFor } from '../testing/query-wrapper';
import { taxFilingStatement, testTaxFiling } from '../testing/tax-filing-fixture';
import { byHand, financedLoan, openSaveApp } from './store-financed-save-setup';

const Q1 = { periodStart: '2026-01-01' as CivilDate, periodEnd: '2026-03-31' as CivilDate };

/** A start row of 1,150.00 with 1,500.00 of tax, as an older app can leave one, in a filed period. */
async function open() {
  const app = await openSaveApp();
  await app.create(financedLoan(), byHand());
  await app.write([
    { sql: `UPDATE entries SET tax_amount = 150000 WHERE kind = 'loan-principal'`, params: [] },
    taxFilingStatement(testTaxFiling('q1', Q1)),
  ]);
  return app;
}

it('asks before a tax above the amount is put right (#710)', async () => {
  const app = await open();
  await app.save(financedLoan(), byHand());
  expect(app.ask).toHaveBeenCalledTimes(1);
  expect((await app.start()).tax_amount).toBe(15000);
});

it('asks before a start row with a tax above the amount is deleted (#710)', async () => {
  const app = await open();
  const Wrapper = wrapperFor(app.database);
  const { result } = renderHook(() => useBulkDelete(), {
    wrapper: ({ children }) =>
      createElement(Wrapper, {
        children: createElement(FiledQuestionProvider, { value: app.ask }, children),
      }),
  });
  const [row] = await app.client.query<{ id: string }>(
    `SELECT id FROM entries WHERE kind = 'loan-principal'`,
  );
  const entry = await getEntry(app.client, (row?.id ?? '') as EntryId);
  await act(() => result.current.mutateAsync({ rows: [{ entry } as SelectionRow] }));
  expect(app.ask).toHaveBeenCalledTimes(1);
});
