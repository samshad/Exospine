// @vitest-environment node
import {
  SYNCED_BACKUP_TABLES,
  type AccountId,
  type BookId,
  type CategoryId,
  type EntryId,
  type LoanId,
  type SavedTitleId,
} from '@/domain';
import { afterEach, describe, expect, it } from 'vitest';

import type { DbClient, SqlValue, Statement } from '../client/db-client';
import {
  countWaiting,
  readMergeBase,
  readSeq,
  setSyncStateStatement,
} from '../repositories/sync-state-repository';
import { migrate } from '../schema/migrate';
import {
  accountStatement,
  bookSeed,
  categorySeed,
  entrySeed,
  loanStatement,
  savedTitleSeed,
  testAccount,
  testBook,
  testCategory,
  testEntry,
  testLoan,
  testSavedTitle,
} from '../testing';
import { createMemoryClient } from '../testing/memory-client';

interface SyncChangeRow extends Record<string, SqlValue> {
  table_name: string;
  item_key: string;
  seq: number;
  auto: number;
}

let client: DbClient;

afterEach(async () => {
  await client.close();
});

const sql = (text: string): Statement => ({ sql: text, params: [] });
const mut = (key: string, insert: Statement[], update: string, remove: string) => ({
  key,
  insert,
  update: sql(update),
  remove: sql(remove),
});

const TABLE_MUTATIONS: Readonly<
  Record<(typeof SYNCED_BACKUP_TABLES)[number], ReturnType<typeof mut>>
> = {
  books: mut(
    'b1',
    bookSeed([testBook({ id: 'b1' as BookId, name: 'Shop' })]),
    `UPDATE books SET name='Shop 2',updated_at=20 WHERE id='b1'`,
    `DELETE FROM books WHERE id='b1'`,
  ),
  accounts: mut(
    'a1',
    [accountStatement(testAccount({ id: 'a1' as AccountId, name: 'Bank' }))],
    `UPDATE accounts SET name='Bank 2',updated_at=20 WHERE id='a1'`,
    `DELETE FROM accounts WHERE id='a1'`,
  ),
  synced_settings: mut(
    'cycleStartDay',
    [sql(`INSERT INTO synced_settings (key,value,updated_at) VALUES ('cycleStartDay','15',10)`)],
    `UPDATE synced_settings SET value='20',updated_at=20 WHERE key='cycleStartDay'`,
    `DELETE FROM synced_settings WHERE key='cycleStartDay'`,
  ),
  categories: mut(
    'c1',
    categorySeed([testCategory({ id: 'c1' as CategoryId, name: 'Food' })]),
    `UPDATE categories SET name='Dining',updated_at=20 WHERE id='c1'`,
    `DELETE FROM categories WHERE id='c1'`,
  ),
  entries: mut(
    'e1',
    entrySeed([testEntry({ id: 'e1' as EntryId })]),
    `UPDATE entries SET title='Tea 2',updated_at=20 WHERE id='e1'`,
    `DELETE FROM entries WHERE id='e1'`,
  ),
  saved_titles: mut(
    'st1',
    savedTitleSeed([testSavedTitle({ id: 'st1' as SavedTitleId, pattern: 'Tea' })]),
    `UPDATE saved_titles SET pattern='Coffee',updated_at=20 WHERE id='st1'`,
    `DELETE FROM saved_titles WHERE id='st1'`,
  ),
  recently_deleted: mut(
    'rd1',
    [
      sql(
        `INSERT INTO recently_deleted (id,group_id,item_type,item_id,rows_json,title,amount_minor,currency,entry_date,account_ids,category_ids,book_ids,deleted_at,created_at,updated_at) VALUES ('rd1','g1','entry','e1','[]','Tea',500,'CAD','2026-01-10','[]','[]','[]',10,10,10)`,
      ),
    ],
    `UPDATE recently_deleted SET title='Tea 2',updated_at=20 WHERE id='rd1'`,
    `DELETE FROM recently_deleted WHERE id='rd1'`,
  ),
  delete_markers: mut(
    'dm1',
    [
      sql(
        `INSERT INTO delete_markers (id,table_name,row_id,deleted_at,created_at,updated_at) VALUES ('dm1','entries','e1',10,10,10)`,
      ),
    ],
    `UPDATE delete_markers SET deleted_at=20,updated_at=20 WHERE id='dm1'`,
    `DELETE FROM delete_markers WHERE id='dm1'`,
  ),
  custom_currencies: mut(
    'cc1',
    [
      sql(
        `INSERT INTO custom_currencies (id,code,name,symbol,exponent,created_at,updated_at) VALUES ('cc1','XTS','Test','T',2,10,10)`,
      ),
    ],
    `UPDATE custom_currencies SET name='Test 2',updated_at=20 WHERE id='cc1'`,
    `DELETE FROM custom_currencies WHERE id='cc1'`,
  ),
  budgets: mut(
    'bg1',
    [
      sql(
        `INSERT INTO budgets (id,name,currency,book_id,kind,side,amount,limit_mode,period_unit,period_length,start_date,end_date,account_ids,included_category_ids,excluded_category_ids,count_balance_corrections,count_loan_entries,count_goal_deposits,colour,is_pinned,is_archived,sort_order,created_at,updated_at) VALUES ('bg1','Food','CAD','home','automatic','expense',10000,'amount','month',1,'2026-01-01',NULL,'[]','[]','[]',0,0,0,NULL,0,0,0,10,10)`,
      ),
    ],
    `UPDATE budgets SET name='Food 2',updated_at=20 WHERE id='bg1'`,
    `DELETE FROM budgets WHERE id='bg1'`,
  ),
  budget_category_limits: mut(
    'bg1:c1',
    [
      sql(
        `INSERT INTO budget_category_limits (budget_id,category_id,limit_amount,limit_share,updated_at) VALUES ('bg1','c1',5000,NULL,10)`,
      ),
    ],
    `UPDATE budget_category_limits SET limit_amount=6000,updated_at=20 WHERE budget_id='bg1' AND category_id='c1'`,
    `DELETE FROM budget_category_limits WHERE budget_id='bg1' AND category_id='c1'`,
  ),
  goals: mut(
    'g1',
    [
      sql(
        `INSERT INTO goals (id,name,currency,target_amount,target_date,colour,icon,emoji,is_pinned,is_archived,sort_order,created_at,updated_at) VALUES ('g1','Trip','CAD',100000,NULL,NULL,NULL,NULL,0,0,0,10,10)`,
      ),
    ],
    `UPDATE goals SET name='Trip 2',updated_at=20 WHERE id='g1'`,
    `DELETE FROM goals WHERE id='g1'`,
  ),
  loans: mut(
    'l1',
    [loanStatement(testLoan({ id: 'l1' as LoanId, name: 'Car' }))],
    `UPDATE loans SET name='Car 2',updated_at=20 WHERE id='l1'`,
    `DELETE FROM loans WHERE id='l1'`,
  ),
  tax_rates: mut(
    'tr1',
    [
      sql(
        `INSERT INTO tax_rates (id,name,label,rate,is_default,is_archived,sort_order,created_at,updated_at) VALUES ('tr1','HST','HST',1400,0,0,0,10,10)`,
      ),
    ],
    `UPDATE tax_rates SET name='HST 2',updated_at=20 WHERE id='tr1'`,
    `DELETE FROM tax_rates WHERE id='tr1'`,
  ),
  saved_reports: mut(
    'sr1',
    [
      sql(
        `INSERT INTO saved_reports (id,name,filter,sort_order,created_at,updated_at) VALUES ('sr1','Monthly','{}',0,10,10)`,
      ),
    ],
    `UPDATE saved_reports SET name='Yearly',updated_at=20 WHERE id='sr1'`,
    `DELETE FROM saved_reports WHERE id='sr1'`,
  ),
  tax_filings: mut(
    'tf1',
    [
      sql(
        `INSERT INTO tax_filings (id,period_start,period_end,filed_on,tax_label,book_id,note,created_at,updated_at,filed_figures) VALUES ('tf1','2026-01-01','2026-03-31','2026-04-15','HST','b1',NULL,10,10,NULL)`,
      ),
    ],
    `UPDATE tax_filings SET note='Done',updated_at=20 WHERE id='tf1'`,
    `DELETE FROM tax_filings WHERE id='tf1'`,
  ),
  entry_attachments: mut(
    'at1',
    [
      sql(
        `INSERT INTO entry_attachments (id,entry_id,drive_file_id,file_name,media_type,size,created_at,updated_at) VALUES ('at1','e1','drive-file-0001','receipt.jpg','image/jpeg',2048,10,10)`,
      ),
    ],
    `UPDATE entry_attachments SET file_name='slip.jpg',updated_at=20 WHERE id='at1'`,
    `DELETE FROM entry_attachments WHERE id='at1'`,
  ),
};

describe('0520-sync-state triggers on all 17 synced tables', () => {
  it('records nothing without recording, and records insert/update/delete on all 17 tables when recording is set', async () => {
    client = await createMemoryClient();
    expect((await migrate(client)).ok).toBe(true);

    for (const table of SYNCED_BACKUP_TABLES) {
      const m = TABLE_MUTATIONS[table];
      await client.transaction([...m.insert, m.update, m.remove]);
    }
    expect(await client.query<SyncChangeRow>('SELECT * FROM sync_changes')).toEqual([]);
    expect(await readSeq(client)).toBe(0);
    expect(await readMergeBase(client)).toEqual({ seq: 0, recording: false });

    await client.transaction([setSyncStateStatement('recording', '1')]);
    expect(await readMergeBase(client)).toEqual({ seq: 0, recording: true });

    for (const table of SYNCED_BACKUP_TABLES) {
      const m = TABLE_MUTATIONS[table];
      const s0 = await readSeq(client);
      await client.transaction(m.insert);
      const s1 = await readSeq(client);
      expect(s1).toBeGreaterThan(s0);
      await client.transaction([m.update]);
      const s2 = await readSeq(client);
      expect(s2).toBeGreaterThan(s1);
      await client.transaction([m.remove]);
      expect(await readSeq(client)).toBeGreaterThan(s2);
    }

    const changes = await client.query<SyncChangeRow>(
      'SELECT table_name, item_key, seq, auto FROM sync_changes ORDER BY table_name, item_key',
    );
    expect(changes).toHaveLength(17);
    for (const table of SYNCED_BACKUP_TABLES) {
      expect(changes.find((c) => c.table_name === table)).toMatchObject({
        item_key: TABLE_MUTATIONS[table].key,
        auto: 0,
      });
    }
    // The count leaves out delete_markers, recently_deleted and entry_attachments: 17 - 3 = 14
    expect(await countWaiting(client)).toBe(14);
  });
});
