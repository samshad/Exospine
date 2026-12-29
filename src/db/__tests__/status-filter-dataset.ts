import {
  type AccountId,
  type CivilDate,
  DEFAULT_ACCOUNT_ID,
  type Entry,
  type EntryStatus,
  type MinorUnits,
  type ScheduleKind,
} from '@/domain';

import type { DbClient } from '../client/db-client';
import { accountStatement, testAccount } from '../testing/account-fixture';
import { made, openLedger } from './overview-fixture';

export const SECOND = testAccount({ id: 'acc-second' as AccountId, name: 'Second' });
export const CASH = testAccount({ id: DEFAULT_ACCOUNT_ID, isDefault: true });

/** A Standard expense of `amount` on `day` of December 2026. */
function row(id: string, dayOfMonth: string, amount: number, over: Partial<Entry> = {}): Entry {
  return made(id, `2026-12-${dayOfMonth}`, { amount: amount as MinorUnits, ...over });
}

const scheduled = (status: EntryStatus, scheduleKind: ScheduleKind, due?: string) => ({
  status,
  scheduleKind,
  dueOn: (due ?? null) as CivilDate | null,
});

/** Both halves of a Transfer whose group is also its row key. */
function pair(group: string, dayOfMonth: string, amount: number, over: Partial<Entry>): Entry[] {
  const half = (suffix: string, direction: Entry['direction'], accountId: AccountId) =>
    row(`${group}-${suffix}`, dayOfMonth, amount, {
      kind: 'transfer',
      categoryId: null,
      transferGroup: group,
      direction,
      accountId,
      ...over,
    });
  return [half('out', 'outflow', DEFAULT_ACCOUNT_ID), half('in', 'inflow', SECOND.id)];
}

export const ROWS: readonly Entry[] = [
  row('plain', '01', 100),
  row('paid-up', '02', 200, scheduled('posted', 'upcoming')),
  row('paid-rep', '03', 300, scheduled('posted', 'repeating')),
  row('paid-sub', '04', 400, scheduled('posted', 'subscription')),
  // Dated 5 Dec but due 25 Dec.
  row('wait-up', '05', 500, scheduled('scheduled', 'upcoming', '2026-12-25')),
  row('wait-rep', '06', 600, scheduled('scheduled', 'repeating', '2026-12-06')),
  row('wait-sub', '07', 700, scheduled('scheduled', 'subscription', '2026-12-07')),
  row('skip-up', '08', 800, scheduled('skipped', 'upcoming')),
  row('skip-rep', '09', 900, scheduled('skipped', 'repeating')),
  row('skip-sub', '10', 1000, scheduled('skipped', 'subscription')),
  ...pair('move', '11', 1100, scheduled('scheduled', 'upcoming', '2026-12-11')),
  // A waiting Installment.
  row('inst', '13', 1200, {
    kind: 'loan-payment',
    loanId: 'l1',
    ...scheduled('scheduled', 'repeating', '2026-12-13'),
  }),
  row('loan-row', '14', 1300, { kind: 'loan-payment', loanId: 'l1' }),
  ...pair('tr', '15', 1400, {}),
];

/** A Transfer pair is one row of the list. */
export const rowKey = (entry: { readonly id: string; readonly transferGroup: string | null }) =>
  entry.transferGroup ?? entry.id;

export const rowKeys = (
  entries: readonly { readonly id: string; readonly transferGroup: string | null }[],
): string[] => [...new Set(entries.map(rowKey))].sort();

export async function openDataset(more: readonly Entry[] = []): Promise<DbClient> {
  const client = await openLedger([...ROWS, ...more]);
  await client.transaction([accountStatement(SECOND)]);
  return client;
}
