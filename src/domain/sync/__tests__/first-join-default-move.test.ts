// @vitest-environment node
import { describe, expect, it } from 'vitest';
import { utcMillis } from '../../dates/instant';
import { mergeDevices } from '../currency-merge';
import { joinData } from '../first-join';
import { namedFile, withData } from './helpers/files';
import { accountRow, bookRow, entryRow, recentlyDeletedRow, settingRow } from './helpers/rows';
import { budgetRow, loanRow, savedReportRow } from './helpers/rows-plan';

const NOW = utcMillis(50_000);

describe('joinData: default Account move & refinement #9', () => {
  it('drops local default Account when currencies differ and nothing locally names it', () => {
    const local = withData({
      books: [bookRow({ id: 'home' })],
      accounts: [accountRow({ id: 'default', name: 'Cash', currency: 'USD', updated_at: 100 })],
      synced_settings: [settingRow('mainCurrency', 'USD', 100)],
    });
    const drive = withData({
      books: [bookRow({ id: 'home' })],
      accounts: [accountRow({ id: 'default', name: 'Cash', currency: 'CAD', updated_at: 100 })],
      synced_settings: [settingRow('mainCurrency', 'CAD', 100)],
    });

    const res = joinData(local, [namedFile('Phone', drive)], 'Laptop', NOW);
    expect('kind' in res).toBe(false);
    if ('kind' in res) return;

    expect(res.data.accounts.map((a) => a.id)).toEqual(['default']);
    expect(res.data.accounts[0]?.currency).toBe('CAD');
  });

  it('moves local default Account to default_<currency>, rewrites every synced column, and is idempotent on both Devices', () => {
    const local = withData({
      books: [bookRow({ id: 'home' })],
      accounts: [
        accountRow({
          id: 'default',
          name: 'Cash',
          currency: 'USD',
          created_at: 100,
          updated_at: 100,
        }),
      ],
      entries: [
        entryRow({ id: 'e-local', account_id: 'default', currency: 'USD', updated_at: 200 }),
      ],
      loans: [loanRow({ id: 'l-local', account_id: 'default', currency: 'USD', updated_at: 200 })],
      budgets: [
        budgetRow({
          id: 'b-local',
          currency: 'USD',
          account_ids: '["default","other"]',
          updated_at: 200,
        }),
      ],
      saved_reports: [
        savedReportRow({
          id: 'sr-local',
          filter: JSON.stringify({ accountIds: ['default', 'other'], books: ['home'] }),
          updated_at: 200,
        }),
      ],
      recently_deleted: [
        recentlyDeletedRow({
          id: 'rd-local',
          account_ids: '["default"]',
          rows_json: JSON.stringify({ entries: [{ id: 'e-del', account_id: 'default' }] }),
          updated_at: 200,
        }),
      ],
      synced_settings: [settingRow('mainCurrency', 'USD', 100)],
    });
    const drive = withData({
      books: [bookRow({ id: 'home' })],
      accounts: [accountRow({ id: 'default', name: 'Cash', currency: 'CAD', updated_at: 100 })],
      entries: [
        entryRow({ id: 'e-drive', account_id: 'default', currency: 'CAD', updated_at: 200 }),
      ],
      synced_settings: [settingRow('mainCurrency', 'CAD', 100)],
    });

    const joined = joinData(local, [namedFile('Phone', drive)], 'Laptop', NOW);
    expect('kind' in joined).toBe(false);
    if ('kind' in joined) return;

    const moved = joined.data.accounts.find((a) => a.id === 'default_USD');
    expect(moved).toBeDefined();
    expect(moved?.name).toBe('Cash (USD)');
    expect(moved?.currency).toBe('USD');
    expect(moved?.is_default).toBe(0);

    // Every local synced column moved off 'default'
    expect(joined.data.entries.find((e) => e.id === 'e-local')?.account_id).toBe('default_USD');
    expect(joined.data.entries.find((e) => e.id === 'e-drive')?.account_id).toBe('default');
    expect(joined.data.loans.find((l) => l.id === 'l-local')?.account_id).toBe('default_USD');
    expect(joined.data.budgets.find((b) => b.id === 'b-local')?.account_ids).toBe(
      '["default_USD","other"]',
    );
    const srFilter = JSON.parse(
      joined.data.saved_reports.find((r) => r.id === 'sr-local')?.filter ?? '{}',
    ) as { accountIds?: string[] };
    expect(srFilter.accountIds).toEqual(['default_USD', 'other']);
    const rd = joined.data.recently_deleted.find((r) => r.id === 'rd-local');
    expect(rd?.account_ids).toBe('["default_USD"]');
    expect(rd?.rows_json).not.toContain('"default"');
    expect(rd?.rows_json).toContain('"default_USD"');

    // Join followed by merge on both Devices changes nothing
    const afterPhone = mergeDevices(drive, [namedFile('Laptop', joined.data)], new Set(), 'Phone');
    expect('kind' in afterPhone).toBe(false);
    if ('kind' in afterPhone) return;

    const secondOnLaptop = mergeDevices(
      joined.data,
      [namedFile('Phone', afterPhone.data)],
      new Set(),
      'Laptop',
    );
    expect('kind' in secondOnLaptop).toBe(false);
    if ('kind' in secondOnLaptop) return;
    expect(secondOnLaptop.changed).toBe(false);

    const secondOnPhone = mergeDevices(
      afterPhone.data,
      [namedFile('Laptop', joined.data)],
      new Set(),
      'Phone',
    );
    expect('kind' in secondOnPhone).toBe(false);
    if ('kind' in secondOnPhone) return;
    expect(secondOnPhone.changed).toBe(false);
  });

  it('skips closed or other-currency default_<currency> slots and reuses open same-currency Account', () => {
    const local = withData({
      books: [bookRow({ id: 'home' })],
      accounts: [
        accountRow({
          id: 'default',
          name: 'My Wallet',
          currency: 'USD',
          created_at: 100,
          updated_at: 150,
        }),
      ],
      entries: [
        entryRow({ id: 'e-local', account_id: 'default', currency: 'USD', updated_at: 200 }),
      ],
      synced_settings: [settingRow('mainCurrency', 'USD', 100)],
    });
    const drive = withData({
      books: [bookRow({ id: 'home' })],
      accounts: [
        accountRow({ id: 'default', currency: 'CAD', updated_at: 100 }),
        accountRow({
          id: 'default_USD',
          currency: 'USD',
          is_default: 0,
          is_closed: 1,
          updated_at: 100,
        }),
        accountRow({
          id: 'default_USD_2',
          currency: 'EUR',
          is_default: 0,
          is_closed: 0,
          updated_at: 100,
        }),
        accountRow({
          id: 'default_USD_3',
          name: 'Drive Open USD',
          currency: 'USD',
          is_default: 0,
          is_closed: 0,
          updated_at: 300,
        }),
      ],
      synced_settings: [settingRow('mainCurrency', 'CAD', 100)],
    });

    const joined = joinData(local, [namedFile('Phone', drive)], 'Laptop', NOW);
    expect('kind' in joined).toBe(false);
    if ('kind' in joined) return;

    expect(joined.data.entries.find((e) => e.id === 'e-local')?.account_id).toBe('default_USD_3');
    const reused = joined.data.accounts.find((a) => a.id === 'default_USD_3');
    expect(reused?.name).toBe('Drive Open USD');
    expect(reused?.updated_at).toBe(NOW);
  });
});
