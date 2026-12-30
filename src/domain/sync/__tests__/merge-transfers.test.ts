// @vitest-environment node
import { describe, expect, it } from 'vitest';
import { mergeData } from '../merge';
import { deviceFile, withData } from './helpers/files';
import { entryRow, markerRow, transferPair } from './helpers/rows';

describe('mergeData: Transfer groups & refinement #6 (Lone Transfer half rule)', () => {
  it('removes both halves when one half has a newer marker, stamping the other half at G stamp', () => {
    const [outHalf, inHalf] = transferPair('tg-1', 't-out', 't-in', 200);
    const local = withData({ entries: [outHalf, { ...inHalf, updated_at: 250 }] });
    const remote = withData({
      delete_markers: [markerRow('entries', 't-out', 300, 'm-out')],
    });

    const res = mergeData(local, [deviceFile(remote)], new Set());
    expect(res.data.entries).toEqual([]);
    const inMarker = res.data.delete_markers.find((m) => m.row_id === 't-in');
    // Group G's stamp is max(200, 250) = 250
    expect(inMarker?.deleted_at).toBe(250);
  });

  it('removes the other half of G with a marker at G stamp when one half loses to a plain row', () => {
    const [outHalf, inHalf] = transferPair('tg-1', 't-out', 't-in', 200);
    const local = withData({ entries: [outHalf, inHalf] });
    const remote = withData({
      entries: [
        entryRow({
          id: 't-out',
          kind: 'standard',
          transfer_group: null,
          title: 'Converted to standard',
          updated_at: 300,
        }),
      ],
    });

    const res = mergeData(local, [deviceFile(remote)], new Set());
    expect(res.data.entries.map((e) => e.id)).toEqual(['t-out']);
    expect(res.data.entries[0]?.kind).toBe('standard');
    const inMarker = res.data.delete_markers.find((m) => m.row_id === 't-in');
    expect(inMarker?.deleted_at).toBe(200);
  });

  it('keeps the other half when some side holds it as a plain row newer than its own marker', () => {
    const [outHalf, inHalf] = transferPair('tg-1', 't-out', 't-in', 200);
    const local = withData({ entries: [outHalf, inHalf] });
    const remoteA = withData({
      entries: [
        entryRow({
          id: 't-out',
          kind: 'standard',
          transfer_group: null,
          title: 'Plain out',
          updated_at: 300,
        }),
      ],
    });
    const remoteB = withData({
      entries: [
        entryRow({
          id: 't-in',
          kind: 'standard',
          transfer_group: null,
          title: 'Plain in',
          updated_at: 180,
        }),
      ],
    });

    const res = mergeData(local, [deviceFile(remoteA), deviceFile(remoteB)], new Set());
    expect(res.data.entries.map((e) => e.id).sort()).toEqual(['t-in', 't-out']);
    expect(res.data.entries.find((e) => e.id === 't-in')?.title).toBe('Plain in');
    expect(res.data.entries.find((e) => e.id === 't-in')?.transfer_group).toBeNull();
  });

  it('does not keep the plain other half if a marker is at or after its stamp', () => {
    const [outHalf, inHalf] = transferPair('tg-1', 't-out', 't-in', 200);
    const local = withData({ entries: [outHalf, inHalf] });
    const remoteA = withData({
      entries: [entryRow({ id: 't-out', kind: 'standard', transfer_group: null, updated_at: 300 })],
    });
    const remoteB = withData({
      entries: [entryRow({ id: 't-in', kind: 'standard', transfer_group: null, updated_at: 180 })],
      delete_markers: [markerRow('entries', 't-in', 180, 'm-in')],
    });

    const res = mergeData(local, [deviceFile(remoteA), deviceFile(remoteB)], new Set());
    expect(res.data.entries.map((e) => e.id)).toEqual(['t-out']);
  });
});
