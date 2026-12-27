import type { Statement, StartupResult } from '@/db';
import { accountStatement, bookSeed, testAccount, testBook, testEntry } from '@/db/testing';
import type {
  AccountId,
  BookId,
  CategoryId,
  CivilDate,
  CurrencyCode,
  Entry,
  EntryId,
  MinorUnits,
  TaxRate,
} from '@/domain';
import { screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { vi } from 'vitest';

import { memoryStart, ONBOARDED, renderApp } from './render-app';

/** Opens `path` with `seed`; `rows()` reads the saved Entries' tax columns, `amount` is the field. */
export async function openTax(path: string, seed: readonly Statement[], title = 'New entry') {
  const base = memoryStart(seed);
  let result: StartupResult | undefined;
  const view = renderApp({ path, start: async () => (result ??= await base()) });
  const user = userEvent.setup({ advanceTimers: vi.advanceTimersByTime });
  const dialog = await screen.findByRole('dialog', { name: title });
  const amount = await within(dialog).findByLabelText('Amount');
  const rows = async () => {
    if (result?.kind !== 'ready') throw new Error('not ready');
    return result.database.client.query(
      `SELECT amount, currency, tax_rate_id, tax_label, tax_rate, tax_amount, tax_is_manual
       FROM entries WHERE kind = 'standard' ORDER BY created_at, id`,
    );
  };
  return { ...view, user, dialog, amount, rows };
}

export const TAX_ON: Statement = {
  sql: "INSERT INTO synced_settings (key, value, updated_at) VALUES ('taxEnabled', 'true', 1)",
  params: [],
};

export const SHOP = testBook({ id: 'shop' as BookId, name: 'Shop' });

/** A Tax Rate row: `thousandths` is the rate times 1000 (14000 is 14%). */
export function rateRow(
  id: string,
  label: string,
  thousandths: number,
  flags: { isDefault?: boolean; isArchived?: boolean } = {},
): Statement {
  return {
    sql: `INSERT INTO tax_rates (id, name, label, rate, is_default, is_archived, sort_order, created_at, updated_at)
      VALUES (?, ?, ?, ?, ?, ?, 0, 1, 1)`,
    params: [
      id,
      `${label} ${id}`,
      label,
      thousandths,
      flags.isDefault === true ? 1 : 0,
      flags.isArchived === true ? 1 : 0,
    ],
  };
}

export const HST = rateRow('hst', 'HST', 14000, { isDefault: true });
export const GST = rateRow('gst', 'GST', 5000);

/** A Business Book "Shop" and a Chequing Account whose default Book is Shop. */
export const BUSINESS_SEED: readonly Statement[] = [
  ...bookSeed([SHOP]),
  accountStatement(
    testAccount({
      id: 'biz' as AccountId,
      name: 'Business Chequing',
      currency: 'CAD' as CurrencyCode,
      defaultBookId: SHOP.id,
      sortOrder: 6,
    }),
  ),
];

/** A Posted Shop sale of 113.00 with 13.00 tax in it unless `over` says otherwise. */
export const sale = (id: string, over: Partial<Entry> = {}) =>
  testEntry({
    id: id as EntryId,
    title: id,
    occurredOn: '2026-08-10' as CivilDate,
    accountId: 'biz' as AccountId,
    bookId: SHOP.id,
    direction: 'inflow',
    categoryId: 'cat-salary' as CategoryId,
    amount: 11300 as MinorUnits,
    taxRate: 13000 as TaxRate,
    taxAmount: 1300 as MinorUnits,
    ...over,
  });

/** A Posted Shop expense of 56.50 with 6.50 tax in it. */
export const purchase = (id: string, over: Partial<Entry> = {}) =>
  sale(id, {
    direction: 'outflow',
    categoryId: 'cat-groceries' as CategoryId,
    amount: 5650 as MinorUnits,
    taxAmount: 650 as MinorUnits,
    ...over,
  });

/** Onboarded, Tax on, Business set up, plus whatever else the test seeds. */
export const taxSeed = (...more: readonly Statement[]): Statement[] => [
  ...ONBOARDED,
  TAX_ON,
  ...BUSINESS_SEED,
  ...more,
];
