import { type BackupData, type BackupEntryRow, type CurrencyCode } from '@/domain';

import type { DbClient } from '../client/db-client';
import { setSyncStateStatement } from '../repositories/sync-state-repository';
import { createSaveTracker } from '../save/save-tracker';
import { migrate } from '../schema/migrate';
import type { MergeWrite } from '../sync/write-merge';
import { firstRunSeed } from '../testing';
import { createMemoryClient } from '../testing/memory-client';
import { createMemoryStorage } from '../testing/memory-storage';

export const EMPTY_DATA: BackupData = {
  books: [],
  accounts: [],
  synced_settings: [],
  categories: [],
  entries: [],
  saved_titles: [],
  recently_deleted: [],
  delete_markers: [],
  custom_currencies: [],
  budgets: [],
  budget_category_limits: [],
  goals: [],
  loans: [],
  tax_rates: [],
  saved_reports: [],
  tax_filings: [],
  entry_attachments: [],
};

export const sampleEntryRow = (id: string, over?: Partial<BackupEntryRow>): BackupEntryRow => ({
  id,
  account_id: 'default',
  category_id: null,
  subcategory_id: null,
  kind: 'standard',
  direction: 'outflow',
  status: 'posted',
  amount: 1200,
  currency: 'CAD',
  occurred_on: '2026-03-01',
  time_of_day: null,
  title: 'Coffee',
  note: '',
  book_id: 'home',
  tax_rate_id: null,
  tax_label: null,
  tax_rate: null,
  tax_amount: null,
  tax_is_manual: 0,
  equivalent_amount: null,
  equivalent_currency: null,
  transfer_group: null,
  loan_id: null,
  goal_id: null,
  manual_budget_id: null,
  excluded_budget_ids: '[]',
  schedule_kind: null,
  due_on: null,
  repeat_every: null,
  repeat_unit: null,
  repeat_end_on: null,
  next_occurrence_created: 0,
  series_id: null,
  series_on: null,
  series_day: null,
  created_at: 500,
  updated_at: 500,
  tax_filing_id: null,
  goal_takes_out: 0,
  loan_interest_amount: null,
  ...over,
});

export const planOf = (over?: Partial<MergeWrite['plan']>): MergeWrite['plan'] => ({
  upserts: EMPTY_DATA,
  settings: [],
  markers: [],
  deletes: {},
  ...over,
});

export const setupSyncDb = async (clients: DbClient[]) => {
  const client = await createMemoryClient();
  clients.push(client);
  const res = await migrate(client);
  if (!res.ok) throw new Error(`migrate failed: ${res.error.code}`);
  await client.transaction([
    ...firstRunSeed('CAD' as CurrencyCode),
    setSyncStateStatement('recording', '1'),
  ]);
  const tracker = createSaveTracker({ client, storage: createMemoryStorage() });
  return { client, tracker };
};
