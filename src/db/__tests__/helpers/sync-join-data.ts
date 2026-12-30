/** A Device whose Main Currency is USD, with everything that can name its Default Account. */
import {
  type AccountId,
  type CurrencyCode,
  DEFAULT_ACCOUNT_ID,
  type SavedReportId,
  utcMillis,
} from '@/domain';

import type { Statement } from '../../client/db-client';
import { setDevicePreferenceStatement } from '../../repositories/device-preferences-repository';
import { createSavedReportStatements } from '../../repositories/saved-reports-repository';
import { budgetStatement, testBudget } from '../../testing/budget-fixture';
import { loanStatement, testLoan } from '../../testing/loan-fixture';
import { reportStateOf } from '../../testing/saved-report-fixture';
import { firstRunSeed } from '../../testing/seeds';
import { deleteEntry, entryStatement } from './sync-data';
import type { Device, World } from './sync-devices';

const USD = 'USD' as CurrencyCode;
const usd = { currency: USD };

const usdSeed: Statement[] = [
  ...firstRunSeed(USD),
  entryStatement('tea', 1000, usd),
  entryStatement('binned', 1000, usd),
  loanStatement(
    testLoan({ startMode: 'account', accountId: DEFAULT_ACCOUNT_ID as AccountId, ...usd }),
  ),
  budgetStatement(testBudget({ accountIds: [DEFAULT_ACCOUNT_ID as AccountId], ...usd })),
  ...createSavedReportStatements(
    {
      id: 'report-1' as SavedReportId,
      name: 'Cash report',
      state: reportStateOf({ accountIds: [DEFAULT_ACCOUNT_ID as AccountId] }),
      sortOrder: 0,
      createdAt: utcMillis(1),
      updatedAt: utcMillis(1),
    },
    utcMillis(1),
  ),
  setDevicePreferenceStatement('primaryAccountId', DEFAULT_ACCOUNT_ID),
];

/** `b` (USD) is asked how to join `a` (CAD). One of `b`'s Entries is in Recently Deleted. */
export async function twoCurrencies(world: World, onA: Statement[] = [], onB: Statement[] = []) {
  const a = await world.device({ seed: [entryStatement('rent'), ...onA] });
  const b = await world.device({ firstRun: false, seed: [...usdSeed, ...onB] });
  await deleteEntry(b, 'binned', 2000);
  await b.quiet();
  return { a, b };
}

const one = async (device: Device, sql: string) => Object.values((await device.query(sql))[0] ?? {});

/** Every place that names an Account, and every amount, on one Device. */
export async function accountsNamed(device: Device) {
  return {
    entries: await device.query(
      'SELECT id, account_id, currency, amount FROM entries ORDER BY id',
    ),
    loan: await one(device, 'SELECT account_id FROM loans'),
    budget: await one(device, 'SELECT account_ids FROM budgets'),
    report: (await one(device, 'SELECT filter FROM saved_reports')).join(),
    bin: await one(device, 'SELECT account_ids FROM recently_deleted'),
    rows: (await one(device, 'SELECT rows_json FROM recently_deleted')).join(),
  };
}

export const accountIds = async (device: Device) =>
  (await device.query<{ id: string }>('SELECT id FROM accounts ORDER BY id')).map((row) => row.id);
