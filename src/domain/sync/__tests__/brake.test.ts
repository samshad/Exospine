// @vitest-environment node
import { describe, expect, it } from 'vitest';
import { checkBrake, keepItems } from '../brake';
import { mergeData } from '../merge';
import { deviceFile, namedFile, withData } from './helpers/files';
import { currencyRow, entryRow, markerRow, recentlyDeletedRow, transferPair } from './helpers/rows';

function makeEntries(count: number, prefix = 'e'): ReturnType<typeof entryRow>[] {
  return Array.from({ length: count }, (_, i) =>
    entryRow({ id: `${prefix}-${String(i)}`, updated_at: 100 }),
  );
}

describe('checkBrake', () => {
  it('stops above 20 removed items and reports the Device with the most markers', () => {
    const local = withData({ entries: makeEntries(300) });
    const markersA = Array.from({ length: 8 }, (_, i) =>
      markerRow('entries', `e-${String(i)}`, 200, `ma-${String(i)}`),
    );
    const markersB = Array.from({ length: 13 }, (_, i) =>
      markerRow('entries', `e-${String(i + 8)}`, 200, `mb-${String(i)}`),
    );
    const fileA = namedFile('Phone', withData({ delete_markers: markersA }));
    const fileB = namedFile('Tablet', withData({ delete_markers: markersB }));

    const plan = mergeData(local, [fileA, fileB], new Set());
    expect(checkBrake(local, plan, [fileA, fileB])).toEqual({ count: 21, device: 'Tablet' });

    // Exactly 20 of 300 (6.67%) does NOT trip the brake
    const file20 = namedFile(
      'Tablet',
      withData({
        delete_markers: Array.from({ length: 20 }, (_, i) =>
          markerRow('entries', `e-${String(i)}`, 200, `m20-${String(i)}`),
        ),
      }),
    );
    const plan20 = mergeData(local, [file20], new Set());
    expect(checkBrake(local, plan20, [file20])).toBeNull();
  });

  it('stops at >= 5 items when > 10% of live items, and counts a Transfer as 2 rows', () => {
    // 5 of 49 = 10.2% -> stops
    const local49 = withData({ entries: makeEntries(49) });
    const del5 = namedFile(
      'Phone',
      withData({
        delete_markers: Array.from({ length: 5 }, (_, i) =>
          markerRow('entries', `e-${String(i)}`, 200),
        ),
      }),
    );
    expect(checkBrake(local49, mergeData(local49, [del5], new Set()), [del5])).toEqual({
      count: 5,
      device: 'Phone',
    });

    // 5 of 50 = 10.0% (not strictly > 10%) -> passes
    const local50 = withData({ entries: makeEntries(50) });
    expect(checkBrake(local50, mergeData(local50, [del5], new Set()), [del5])).toBeNull();

    // 4 of 10 = 40% (< 5) -> passes
    const local10 = withData({ entries: makeEntries(10) });
    const del4 = namedFile(
      'Phone',
      withData({
        delete_markers: Array.from({ length: 4 }, (_, i) =>
          markerRow('entries', `e-${String(i)}`, 200),
        ),
      }),
    );
    expect(checkBrake(local10, mergeData(local10, [del4], new Set()), [del4])).toBeNull();

    // 3 Transfers = 6 rows out of 10 live rows -> stops with count 6
    const [t1a, t1b] = transferPair('g1', 't1a', 't1b', 100);
    const [t2a, t2b] = transferPair('g2', 't2a', 't2b', 100);
    const [t3a, t3b] = transferPair('g3', 't3a', 't3b', 100);
    const localTx = withData({ entries: [t1a, t1b, t2a, t2b, t3a, t3b, ...makeEntries(4)] });
    const delTx = namedFile(
      'Phone',
      withData({
        delete_markers: [
          markerRow('entries', 't1a', 200),
          markerRow('entries', 't2a', 200),
          markerRow('entries', 't3a', 200),
        ],
      }),
    );
    expect(checkBrake(localTx, mergeData(localTx, [delTx], new Set()), [delTx])).toEqual({
      count: 6,
      device: 'Phone',
    });
  });

  it('ignores Installment-to-payment swaps in checkBrake', () => {
    const installments = Array.from({ length: 6 }, (_, i) =>
      entryRow({
        id: `inst-${String(i)}`,
        kind: 'loan-payment',
        loan_id: 'l-1',
        status: 'scheduled',
        updated_at: 100,
      }),
    );
    const payments = Array.from({ length: 6 }, (_, i) =>
      entryRow({
        id: `inst-${String(i)}_p`,
        kind: 'loan-payment',
        loan_id: 'l-1',
        status: 'posted',
        updated_at: 200,
      }),
    );
    const local = withData({ entries: installments });
    const remote = namedFile(
      'Phone',
      withData({
        entries: payments,
        delete_markers: installments.map((inst) => markerRow('entries', inst.id, 200)),
      }),
    );
    const plan = mergeData(local, [remote], new Set());
    expect(checkBrake(local, plan, [remote])).toBeNull();
  });
});

describe('keepItems', () => {
  it('stamps kept items past markers, removes matching Recently Deleted copies, keeps used Custom Currencies, and skips paid Installments', () => {
    const local = withData({
      custom_currencies: [currencyRow({ id: 'cc-1', code: 'XBT', updated_at: 100 })],
      entries: [
        entryRow({ id: 'e-1', currency: 'XBT', updated_at: 100 }),
        entryRow({
          id: 'inst-1',
          kind: 'loan-payment',
          loan_id: 'l-1',
          status: 'scheduled',
          updated_at: 100,
        }),
      ],
    });
    const remote = withData({
      entries: [
        entryRow({
          id: 'inst-1_p',
          kind: 'loan-payment',
          loan_id: 'l-1',
          status: 'posted',
          updated_at: 250,
        }),
        entryRow({ id: 'e-new', title: 'Remote addition', updated_at: 300 }),
      ],
      recently_deleted: [
        recentlyDeletedRow({
          id: 'rd-e1',
          item_type: 'entry',
          item_id: 'e-1',
          deleted_at: 250,
          updated_at: 250,
        }),
      ],
      delete_markers: [
        markerRow('entries', 'e-1', 250, 'm-e1'),
        markerRow('custom_currencies', 'cc-1', 260, 'm-cc1'),
        markerRow('entries', 'inst-1', 250, 'm-inst1'),
      ],
    });

    const plan = mergeData(local, [deviceFile(remote)], new Set());
    const kept = keepItems(local, plan);

    // e-1 kept at marker + 1
    expect(kept.data.entries.find((e) => e.id === 'e-1')?.updated_at).toBe(251);
    // Remote non-deleted addition still merged
    expect(kept.data.entries.find((e) => e.id === 'e-new')?.title).toBe('Remote addition');
    // Paid Installment NOT revived
    expect(kept.data.entries.find((e) => e.id === 'inst-1')).toBeUndefined();
    expect(kept.data.entries.find((e) => e.id === 'inst-1_p')).toBeDefined();
    // Matching Recently Deleted copy removed with its own marker
    expect(kept.data.recently_deleted.find((r) => r.id === 'rd-e1')).toBeUndefined();
    expect(
      kept.data.delete_markers.find(
        (m) => m.table_name === 'recently_deleted' && m.row_id === 'rd-e1',
      ),
    ).toBeDefined();
    // Custom Currency used by kept e-1 stays stamped past its marker
    const cc = kept.data.custom_currencies.find((c) => c.id === 'cc-1');
    expect(cc).toBeDefined();
    expect(cc?.updated_at).toBe(261);
  });
});
