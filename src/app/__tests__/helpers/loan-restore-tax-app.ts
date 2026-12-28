/** A store-financed Loan with a deleted Principal row, on the Recently Deleted screen (#700). */
import type { StartupResult, Statement } from '@/db';
import { createEntryStatement } from '@/db/repositories/entries-repository';
import { deleteBundleStatements } from '@/db/repositories/recently-deleted-repository';
import { bookSeed, loanRow, loanStatement, testLoan } from '@/db/testing';
import {
  buildDeleteBundle,
  type CivilDate,
  type Entry,
  type LoanId,
  type MinorUnits,
  utcMillis,
} from '@/domain';
import { act, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { vi } from 'vitest';

import { entryTarget, itemRow, NOW } from './bin-app';
import { CATALOG, INCOME } from './loan-editor-setup';
import { memoryStart, ONBOARDED, renderApp } from './render-app';
import { SHOP, TAX_ON } from './tax-entry-seed';

export const SENTENCE =
  'If this entry came back, the tax on this loan would no longer count. Remove the tax or change the start date in the loan first, then restore this entry.';

export const BIN_PATH = '/settings/recently-deleted';

const LOAN = 'l1' as LoanId;
const loan = testLoan({
  id: LOAN,
  name: 'Car loan',
  direction: 'borrowed',
  principal: 115000 as MinorUnits,
  bookId: SHOP.id,
  countedCategoryId: INCOME.id,
});

/** A Principal row of the Loan, made on `day` at `hour`, with `tax` typed by hand. */
export function principal(id: string, amount: number, day: string, hour = 15, tax?: number) {
  return loanRow(id, LOAN, 'loan-principal', amount, {
    title: id,
    direction: 'inflow',
    bookId: SHOP.id,
    accountId: null,
    occurredOn: day as CivilDate,
    createdAt: utcMillis(Date.parse(`${day}T${String(hour)}:00:00Z`)),
    ...(tax === undefined ? {} : { taxAmount: tax as MinorUnits, taxIsManual: true }),
  });
}

export const loanSeed = (...live: readonly Entry[]): Statement[] => [
  ...CATALOG,
  ...bookSeed([SHOP]),
  TAX_ON,
  loanStatement(loan),
  ...live.map(createEntryStatement),
];

/** `live` rows stored, and `deleted` rows removed by one action. */
export const binSeed = (live: readonly Entry[], deleted: readonly Entry[]): Statement[] => [
  ...loanSeed(...live),
  ...deleted.map(createEntryStatement),
  ...deleteBundleStatements(
    buildDeleteBundle(deleted.map(entryTarget), utcMillis(NOW - 1000), 'g'),
  ),
];

/** The app at `path` after `from`, over data that outlives the page, so it can be reloaded. */
export function openOver(seed: readonly Statement[], path = BIN_PATH, from = '/settings') {
  const boot = memoryStart([...ONBOARDED, ...seed]);
  let opened: Promise<StartupResult> | undefined;
  const start = () => (opened ??= boot());
  const user = userEvent.setup({ advanceTimers: vi.advanceTimersByTime });
  const render = () => renderApp({ path, from, historyKey: 'k1', start });
  let view = render();
  const query = async (sql: string) => {
    const result = await start();
    if (result.kind !== 'ready') throw new Error('not started');
    return result.database.client.query(sql);
  };
  const settle = () => act(() => new Promise<void>((done) => setTimeout(done, 150)));
  return {
    user,
    query,
    settle,
    at: () => view.router.state.location.pathname,
    go: (to: string | -1) =>
      act(async () => {
        await (to === -1 ? view.router.navigate(-1) : view.router.navigate(to));
      }),
    reload: () => {
      view.unmount();
      view = render();
    },
    /** Every stored Entry and every item in Recently Deleted, whole. */
    stored: async () => ({
      entries: await query('SELECT * FROM entries ORDER BY id'),
      bin: await query('SELECT * FROM recently_deleted ORDER BY item_id'),
    }),
    /** The live Principal rows and the ids in Recently Deleted. */
    rows: async () => ({
      live: await query(
        `SELECT id, amount, occurred_on, tax_amount FROM entries
         WHERE kind = 'loan-principal' ORDER BY occurred_on, created_at`,
      ),
      bin: await query('SELECT item_id FROM recently_deleted ORDER BY item_id'),
    }),
    restoreButton: async (title: string) =>
      within(await itemRow(title)).getByRole('button', { name: 'Restore' }),
    refusal: () => screen.findByRole('dialog', { name: 'Cannot restore entry' }),
  };
}
