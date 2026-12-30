// @vitest-environment node
import { describe, expect, it } from 'vitest';
import { mergeData } from '../merge';
import { deviceFile, withData } from './helpers/files';
import { entryRow, markerRow, transferPair } from './helpers/rows';

describe('mergeData: beaten Auto-payment walk', () => {
  it('removes autoMade chain _n1, _n2 with markers at row + 1 when beaten by remote change', () => {
    const local = withData({
      entries: [
        entryRow({ id: 'bill', status: 'posted', created_at: 100, updated_at: 101 }),
        entryRow({ id: 'bill_n1', status: 'posted', created_at: 101, updated_at: 101 }),
        entryRow({ id: 'bill_n2', status: 'scheduled', created_at: 102, updated_at: 102 }),
      ],
    });
    const remote = withData({
      entries: [entryRow({ id: 'bill', status: 'scheduled', amount: 2500, updated_at: 500 })],
    });

    const res = mergeData(local, [deviceFile(remote)], new Set(['bill', 'bill_n1', 'bill_n2']));
    expect(res.data.entries.map((e) => e.id)).toEqual(['bill']);
    expect(res.data.entries[0]?.amount).toBe(2500);

    const m1 = res.data.delete_markers.find((m) => m.row_id === 'bill_n1');
    const m2 = res.data.delete_markers.find((m) => m.row_id === 'bill_n2');
    expect(m1?.deleted_at).toBe(102);
    expect(m2?.deleted_at).toBe(103);
  });

  it('stops walk at first row in an incoming file so that row and all after stay (March–June)', () => {
    const local = withData({
      entries: [
        entryRow({ id: 'mar', status: 'posted', created_at: 100, updated_at: 101 }),
        entryRow({ id: 'mar_n1', status: 'posted', created_at: 101, updated_at: 102 }),
        entryRow({ id: 'mar_n2', status: 'posted', created_at: 102, updated_at: 103 }),
        entryRow({ id: 'mar_n3', status: 'scheduled', created_at: 103, updated_at: 103 }),
      ],
    });
    const phone = withData({
      entries: [
        entryRow({ id: 'mar', status: 'posted', note: 'phone note', updated_at: 400 }),
        entryRow({ id: 'mar_n1', status: 'scheduled', created_at: 101, updated_at: 101 }),
      ],
    });

    const autoMade = new Set(['mar', 'mar_n1', 'mar_n2', 'mar_n3']);
    const res = mergeData(local, [deviceFile(phone)], autoMade);
    expect(res.data.entries.map((e) => e.id).sort()).toEqual(['mar', 'mar_n1', 'mar_n2', 'mar_n3']);
    expect(res.data.entries.find((e) => e.id === 'mar')?.note).toBe('phone note');
  });

  it('keeps next bill when the beaten bill was NOT in autoMade', () => {
    const local = withData({
      entries: [
        entryRow({ id: 'bill', status: 'posted', created_at: 100, updated_at: 101 }),
        entryRow({ id: 'bill_n1', status: 'scheduled', created_at: 101, updated_at: 101 }),
      ],
    });
    const remote = withData({
      delete_markers: [markerRow('entries', 'bill', 500)],
    });

    const res = mergeData(local, [deviceFile(remote)], new Set(['bill_n1']));
    expect(res.data.entries.map((e) => e.id)).toEqual(['bill_n1']);
  });

  it('refinement #7: never takes back a user-edited bill (updated_at > created_at + 1) nor any after it', () => {
    const local = withData({
      entries: [
        entryRow({ id: 'bill', status: 'posted', created_at: 100, updated_at: 101 }),
        entryRow({ id: 'bill_n1', status: 'posted', created_at: 101, updated_at: 105 }),
        entryRow({ id: 'bill_n2', status: 'scheduled', created_at: 102, updated_at: 102 }),
      ],
    });
    const remote = withData({
      delete_markers: [markerRow('entries', 'bill', 500)],
    });

    const res = mergeData(local, [deviceFile(remote)], new Set(['bill', 'bill_n1', 'bill_n2']));
    expect(res.data.entries.map((e) => e.id).sort()).toEqual(['bill_n1', 'bill_n2']);
  });

  it('removes both halves of a beaten Transfer chain, but keeps both when either half was user-edited', () => {
    const [t0Out, t0In] = transferPair('tg', 't-a', 't-b', 100);
    const [t1Out, t1In] = transferPair('tg_n1', 't-a_n1', 't-b_n1', 101);
    const [t2Out, t2In] = transferPair('tg_n2', 't-a_n2', 't-b_n2', 102);

    const localClean = withData({
      entries: [t0Out, t0In, t1Out, t1In, t2Out, t2In],
    });
    const remote = withData({
      delete_markers: [markerRow('entries', 't-a', 500)],
    });

    const cleaned = mergeData(localClean, [deviceFile(remote)], new Set(['tg', 'tg_n1', 'tg_n2']));
    expect(cleaned.data.entries).toEqual([]);
    expect(cleaned.data.delete_markers.find((m) => m.row_id === 't-a_n1')?.deleted_at).toBe(102);
    expect(cleaned.data.delete_markers.find((m) => m.row_id === 't-b_n1')?.deleted_at).toBe(102);

    // Refinement #7 for Transfer: editing one half of tg_n1 keeps both halves of tg_n1 and tg_n2
    const editedT1In = { ...t1In, updated_at: 110 };
    const localEdited = withData({
      entries: [t0Out, t0In, t1Out, editedT1In, t2Out, t2In],
    });
    const kept = mergeData(localEdited, [deviceFile(remote)], new Set(['tg', 'tg_n1', 'tg_n2']));
    expect(kept.data.entries.map((e) => e.id).sort()).toEqual([
      't-a_n1',
      't-a_n2',
      't-b_n1',
      't-b_n2',
    ]);
  });
});

describe('mergeData: refinement #5 (Installments & Vanished Installment rule)', () => {
  it('removes autoMade payment <id>_p when remote beats Auto-pay marker for the Installment', () => {
    const local = withData({
      entries: [
        entryRow({
          id: 'inst-1_p',
          kind: 'loan-payment',
          loan_id: 'l-1',
          created_at: 101,
          updated_at: 101,
        }),
      ],
      delete_markers: [markerRow('entries', 'inst-1', 101, 'm-auto')],
    });
    const remote = withData({
      entries: [
        entryRow({
          id: 'inst-1',
          kind: 'loan-payment',
          loan_id: 'l-1',
          status: 'scheduled',
          amount: 15000,
          updated_at: 300,
        }),
      ],
    });

    const res = mergeData(local, [deviceFile(remote)], new Set(['inst-1_p']));
    expect(res.data.entries.map((e) => e.id)).toEqual(['inst-1']);
    expect(res.data.delete_markers.find((m) => m.row_id === 'inst-1_p')?.deleted_at).toBe(102);
  });

  it('keeps stored <id>_p and marks waiting Installment at installment + 1', () => {
    const local = withData({
      entries: [
        entryRow({
          id: 'inst-1',
          kind: 'loan-payment',
          loan_id: 'l-1',
          status: 'scheduled',
          updated_at: 200,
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
      ],
    });

    const res = mergeData(local, [deviceFile(remote)], new Set());
    expect(res.data.entries.map((e) => e.id)).toEqual(['inst-1_p']);
    const instMarker = res.data.delete_markers.find((m) => m.row_id === 'inst-1');
    expect(instMarker?.deleted_at).toBe(201);
  });

  it('refinement #5: merge-made Installment marker does not hide waiting Installment once <id>_p is gone', () => {
    // First merge created a merge-made marker for inst-1 while inst-1_p was stored
    const inst = entryRow({
      id: 'inst-1',
      kind: 'loan-payment',
      loan_id: 'l-1',
      status: 'scheduled',
      updated_at: 200,
    });
    const pay = entryRow({
      id: 'inst-1_p',
      kind: 'loan-payment',
      loan_id: 'l-1',
      status: 'posted',
      updated_at: 250,
    });
    const first = mergeData(
      withData({ entries: [inst] }),
      [deviceFile(withData({ entries: [pay] }))],
      new Set(),
    );
    const mergeMarker = first.data.delete_markers.find((m) => m.row_id === 'inst-1');
    expect(mergeMarker).toBeDefined();
    if (!mergeMarker) return;

    // Now another Device deleted inst-1_p (payment is gone), and a Device still has inst-1 + mergeMarker
    const localWithInst = withData({ entries: [inst] });
    const remoteDeletedPay = withData({
      delete_markers: [mergeMarker, markerRow('entries', 'inst-1_p', 400, 'm-del-pay')],
    });
    const second = mergeData(localWithInst, [deviceFile(remoteDeletedPay)], new Set());
    expect(second.data.entries.map((e) => e.id)).toEqual(['inst-1']);
    expect(second.data.entries[0]?.updated_at).toBe(mergeMarker.deleted_at + 1);
  });
});
