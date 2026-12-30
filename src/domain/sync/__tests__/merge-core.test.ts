// @vitest-environment node
import { describe, expect, it } from 'vitest';
import { mergeData } from '../merge';
import { deviceFile, withData } from './helpers/files';
import {
  accountRow,
  bookRow,
  categoryRow,
  entryRow,
  markerRow,
  recentlyDeletedRow,
  settingRow,
} from './helpers/rows';
import { budgetLimitRow, budgetRow } from './helpers/rows-plan';

describe('mergeData: LWW, tie-break, markers, and tables', () => {
  it('picks the row with higher updated_at and tie-breaks by larger canonical JSON', () => {
    const local = withData({
      entries: [
        entryRow({ id: 'e-lww', title: 'Old', updated_at: 100 }),
        entryRow({ id: 'e-tie', title: 'Alpha', updated_at: 200 }),
      ],
    });
    const remote = withData({
      entries: [
        entryRow({ id: 'e-lww', title: 'New', updated_at: 150 }),
        entryRow({ id: 'e-tie', title: 'Zeta', updated_at: 200 }),
      ],
    });

    const ab = mergeData(local, [deviceFile(remote)], new Set());
    const ba = mergeData(remote, [deviceFile(local)], new Set());

    expect(ab.data.entries.find((e) => e.id === 'e-lww')?.title).toBe('New');
    expect(ab.data.entries.find((e) => e.id === 'e-tie')?.title).toBe('Zeta');
    expect(ba.data.entries.find((e) => e.id === 'e-tie')?.title).toBe('Zeta');
    expect(ab.changed).toBe(true);
  });

  it('deletes rows when newest deleted_at >= updated_at across standard, composite, and settings keys', () => {
    const local = withData({
      entries: [
        entryRow({ id: 'e-eq', updated_at: 200 }),
        entryRow({ id: 'e-newer', updated_at: 250 }),
      ],
      budget_category_limits: [
        budgetLimitRow({ budget_id: 'b-1', category_id: 'cat-1', updated_at: 200 }),
      ],
      synced_settings: [settingRow('cycleStartDay', '15', 200)],
    });
    const remote = withData({
      delete_markers: [
        markerRow('entries', 'e-eq', 200, 'm-eq'),
        markerRow('entries', 'e-newer', 249, 'm-older'),
        markerRow('budget_category_limits', 'b-1:cat-1', 210, 'm-bcl'),
        markerRow('synced_settings', 'cycleStartDay', 200, 'm-set'),
      ],
    });

    const res = mergeData(local, [deviceFile(remote)], new Set());
    expect(res.data.entries.map((e) => e.id)).toEqual(['e-newer']);
    expect(res.deletes.entries).toEqual(['e-eq']);
    expect(res.data.budget_category_limits).toEqual([]);
    expect(res.deletes.budget_category_limits).toEqual(['b-1:cat-1']);
    expect(res.data.synced_settings).toEqual([]);
    expect(res.deletes.synced_settings).toEqual(['cycleStartDay']);
  });

  it('keeps markers for Home and Default Account without deleting them', () => {
    const local = withData({
      books: [bookRow({ id: 'home', updated_at: 50 })],
      accounts: [accountRow({ id: 'default', updated_at: 50 })],
    });
    const remote = withData({
      delete_markers: [
        markerRow('books', 'home', 999, 'm-home'),
        markerRow('accounts', 'default', 999, 'm-def'),
      ],
    });

    const res = mergeData(local, [deviceFile(remote)], new Set());
    expect(res.data.books.map((b) => b.id)).toEqual(['home']);
    expect(res.data.accounts.map((a) => a.id)).toEqual(['default']);
    expect(res.data.delete_markers.map((m) => m.id).sort()).toEqual(['m-def', 'm-home']);
  });

  it('keeps all markers from every side, including two marker ids for the same row', () => {
    const local = withData({
      delete_markers: [markerRow('entries', 'e-1', 200, 'm-a')],
    });
    const remote = withData({
      delete_markers: [markerRow('entries', 'e-1', 250, 'm-b')],
    });

    const res = mergeData(local, [deviceFile(remote)], new Set());
    expect(res.data.delete_markers.map((m) => m.id).sort()).toEqual(['m-a', 'm-b']);
    expect(res.markers.map((m) => m.id)).toEqual(['m-b']);
  });

  it('merges recently_deleted as a table and keeps a copy even when its live row wins', () => {
    const live = entryRow({ id: 'e-1', updated_at: 300 });
    const binCopy = recentlyDeletedRow({
      id: 'rd-1',
      item_id: 'e-1',
      deleted_at: 200,
      updated_at: 200,
    });
    const local = withData({ entries: [live] });
    const remote = withData({
      recently_deleted: [binCopy],
      delete_markers: [markerRow('entries', 'e-1', 200, 'm-e1')],
    });

    const res = mergeData(local, [deviceFile(remote)], new Set());
    expect(res.data.entries.map((e) => e.id)).toEqual(['e-1']);
    expect(res.data.recently_deleted.map((r) => r.id)).toEqual(['rd-1']);
  });

  it('merges rows with missing links as-is and reports accurate missingLinks count', () => {
    const local = withData({
      books: [bookRow({ id: 'home' })],
      accounts: [accountRow({ id: 'default' })],
      categories: [categoryRow({ id: 'cat-1' })],
      budgets: [budgetRow({ id: 'b-1', book_id: 'home' })],
      recently_deleted: [
        recentlyDeletedRow({ id: 'rd-cat', item_type: 'category', item_id: 'cat-in-bin' }),
      ],
    });
    const remote = withData({
      entries: [
        entryRow({ id: 'e-ok', account_id: 'default', category_id: 'cat-1', book_id: 'home' }),
        entryRow({
          id: 'e-in-bin',
          account_id: 'default',
          category_id: 'cat-in-bin',
          book_id: 'home',
        }),
        entryRow({
          id: 'e-missing-acc',
          account_id: 'acc-gone',
          category_id: 'cat-1',
          book_id: 'home',
        }),
        entryRow({
          id: 'e-missing-goal',
          account_id: 'default',
          category_id: 'cat-1',
          goal_id: 'g-gone',
        }),
      ],
    });

    const res = mergeData(local, [deviceFile(remote)], new Set());
    expect(res.data.entries).toHaveLength(4);
    expect(res.missingLinks).toBe(2);
  });
});
