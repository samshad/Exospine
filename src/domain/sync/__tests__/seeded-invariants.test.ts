// @vitest-environment node
import { describe, expect, it } from 'vitest';
import { SYNCED_BACKUP_TABLES, type BackupData } from '../../snapshot/backup-schema';
import { mergeData } from '../merge';
import { rowKey } from '../merge-row';
import { deviceFile, withData } from './helpers/files';
import {
  accountRow,
  bookRow,
  categoryRow,
  entryRow,
  markerRow,
  recentlyDeletedRow,
  settingRow,
  transferPair,
} from './helpers/rows';
import { budgetLimitRow, budgetRow, goalRow, loanRow, savedReportRow } from './helpers/rows-plan';

/** Mulberry32 deterministic PRNG for fixed-seed tests. */
function mulberry32(seed: number): () => number {
  let s = seed >>> 0;
  return () => {
    s = (s + 0x6d2b79f5) >>> 0;
    let t = Math.imul(s ^ (s >>> 15), 1 | s);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4_294_967_296;
  };
}

function makeDeviceData(seed: number, deviceTag: string): BackupData {
  const rand = mulberry32(seed);
  const stamp = (): number => 100 + Math.floor(rand() * 10) * 50;

  const entries = Array.from({ length: 12 }, (_, i) =>
    entryRow({
      id: `e-${String(i)}`,
      title: `${deviceTag}-title-${String(i)}`,
      amount: 100 + Math.floor(rand() * 5000),
      updated_at: stamp(),
    }),
  );
  const [ta, tb] = transferPair('tg-shared', 'tx-a', 'tx-b', stamp(), {
    title: `${deviceTag}-tx`,
  });

  const markers = [];
  for (let i = 0; i < 4; i++) {
    const idx = Math.floor(rand() * 12);
    markers.push(markerRow('entries', `e-${String(idx)}`, stamp(), `m-${deviceTag}-${String(i)}`));
  }

  return withData({
    books: [
      bookRow({ id: 'home', updated_at: 0 }),
      bookRow({ id: 'biz-1', name: `${deviceTag}-biz`, is_default: 0, updated_at: stamp() }),
    ],
    accounts: [
      accountRow({ id: 'default', updated_at: 100 }),
      accountRow({ id: 'acc-2', name: `${deviceTag}-acc`, is_default: 0, updated_at: stamp() }),
    ],
    categories: [categoryRow({ id: 'cat-1', name: `${deviceTag}-cat`, updated_at: stamp() })],
    entries: [...entries, ta, tb],
    budgets: [budgetRow({ id: 'b-1', name: `${deviceTag}-b`, updated_at: stamp() })],
    budget_category_limits: [
      budgetLimitRow({
        budget_id: 'b-1',
        category_id: 'cat-1',
        limit_amount: 1000 + Math.floor(rand() * 5000),
        updated_at: stamp(),
      }),
    ],
    goals: [goalRow({ id: 'g-1', name: `${deviceTag}-g`, updated_at: stamp() })],
    loans: [loanRow({ id: 'l-1', name: `${deviceTag}-l`, updated_at: stamp() })],
    saved_reports: [savedReportRow({ id: 'sr-1', name: `${deviceTag}-sr`, updated_at: stamp() })],
    recently_deleted: [
      recentlyDeletedRow({ id: `rd-${deviceTag}`, item_id: 'e-0', updated_at: stamp() }),
    ],
    synced_settings: [
      settingRow('mainCurrency', 'CAD', 100),
      settingRow('cycleStartDay', String(1 + Math.floor(rand() * 28)), stamp()),
    ],
    delete_markers: markers,
  });
}

function normalize(data: BackupData): Record<string, readonly object[]> {
  const out: Record<string, readonly object[]> = {};
  for (const table of SYNCED_BACKUP_TABLES) {
    out[table] = [...data[table]].sort((a, b) => rowKey(table, a).localeCompare(rowKey(table, b)));
  }
  return out;
}

describe('mergeData: seeded order-independence, idempotency, and key uniqueness', () => {
  it('produces identical state regardless of incoming file order, is idempotent, and has no duplicate keys', () => {
    const local = makeDeviceData(101, 'local');
    const files = [
      deviceFile(makeDeviceData(202, 'phone')),
      deviceFile(makeDeviceData(303, 'tablet')),
      deviceFile(makeDeviceData(404, 'laptop')),
    ];

    const perms: [number, number, number][] = [
      [0, 1, 2],
      [0, 2, 1],
      [1, 0, 2],
      [1, 2, 0],
      [2, 0, 1],
      [2, 1, 0],
    ];

    const baseline = mergeData(local, files, new Set());
    const baselineNorm = normalize(baseline.data);

    // No duplicate keys in any table
    for (const table of SYNCED_BACKUP_TABLES) {
      const keys = baseline.data[table].map((row) => rowKey(table, row));
      expect(new Set(keys).size).toBe(keys.length);
    }

    // All 6 permutations of incoming files produce the exact same merged data
    for (const [a, b, c] of perms) {
      const ordered = [files[a], files[b], files[c]].filter((f) => f !== undefined);
      const res = mergeData(local, ordered, new Set());
      expect(normalize(res.data)).toEqual(baselineNorm);
    }

    // Merging a second time gives changed: false and no diffs
    const second = mergeData(baseline.data, files, new Set());
    expect(second.changed).toBe(false);
    expect(second.markers).toEqual([]);
    expect(second.settings).toEqual([]);
    expect(second.deletes).toEqual({});
    for (const table of SYNCED_BACKUP_TABLES) {
      expect(second.upserts[table]).toEqual([]);
    }
  });
});
