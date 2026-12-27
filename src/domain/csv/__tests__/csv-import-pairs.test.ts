import { describe, expect, it } from 'vitest';
import { pairImportedTransfers, parseCsvRow, parseCsvText } from '../index';
import { atRow, mustOk } from './csv-import-plan-fixtures';

describe('pairImportedTransfers', () => {
  function preV1Pairs() {
    const csv = [
      'id,account,amount,currency,date,type,pair_id',
      't1,Chequing,-100.00,USD,2026-01-01,,t2',
      't2,Savings,100.00,USD,2026-01-01,,',
      't3,Chequing,-100.00,USD,2026-01-01,,t2',
      's1,Chequing,-25.00,USD,2026-01-02,,',
      't4,Chequing,-50.00,USD,2026-01-03,,missing-id',
    ].join('\n');
    const table = mustOk(parseCsvText(csv));
    // s1 has pair_id in pre-v1, so force kind='standard' on s1 by using v1 format for mixed test,
    // or test pre-v1 pairing on t1..t4 and v1 on s1 + 3rd half:
    const parsedPreV1 = table.rows.map((r) =>
      mustOk(parseCsvRow(r, { headers: table.headers, format: 'pre-v1' })),
    );
    let seq = 0;
    const paired = pairImportedTransfers(parsedPreV1, 'pre-v1', () => `gen-${String(++seq)}`);
    const g1 = paired.transferGroups.get(atRow(parsedPreV1, 0).rowNumber);
    const g2 = paired.transferGroups.get(atRow(parsedPreV1, 1).rowNumber);
    const g3 = paired.transferGroups.get(atRow(parsedPreV1, 2).rowNumber);
    return { parsedPreV1, paired, g1, g2, g3 };
  }

  it('pairs two pre-v1 rows by a one-sided pair_id', () => {
    const { g1, g2 } = preV1Pairs();

    expect(g1).toBeTruthy();
    expect(g1).toBe(g2);
  });

  it('splits a third half off into its own group and says so', () => {
    const { paired, g1, g3 } = preV1Pairs();

    expect(g3).toBeTruthy();
    expect(g3).not.toBe(g1);
    expect(paired.notes.some((n) => n.includes('two halves'))).toBe(true);
    expect(paired.oneSidedTransferCount).toBe(2); // t3 (split) and t4 (missing-id)
  });

  function v1Pairs() {
    const csv = [
      'id,account,amount,currency,date,kind,direction,pair_id',
      's1,Chequing,-10.00,USD,2026-01-01,standard,outflow,tg-1',
      't1,Chequing,-20.00,USD,2026-01-02,transfer,outflow,tg-2',
      't2,Savings,-20.00,USD,2026-01-02,transfer,outflow,tg-2',
    ].join('\n');
    const table = mustOk(parseCsvText(csv));
    const rows = table.rows.map((r) =>
      mustOk(parseCsvRow(r, { headers: table.headers, format: 'v1' })),
    );
    let seq = 0;
    const paired = pairImportedTransfers(rows, 'v1', () => `gen-${String(++seq)}`);
    return { rows, paired };
  }

  it('ignores pair_id on a v1 row that is no Transfer', () => {
    const { rows, paired } = v1Pairs();

    expect(paired.transferGroups.get(atRow(rows, 0).rowNumber)).toBeNull();
    expect(paired.notes.some((n) => n.includes('Row 2') && n.includes('non-transfer'))).toBe(true);
  });

  it('marks two halves in the same direction as mismatched', () => {
    const { paired } = v1Pairs();

    expect(paired.pairs[0]?.mismatched).toBe(true);
    expect(paired.oneSidedTransferCount).toBe(0);
  });
});
