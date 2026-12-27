import { describe, expect, it } from 'vitest';
import { detectCsvFormat, parseCsvRow, parseCsvText } from '../index';

function mustOk<T>(res: { ok: true; value: T } | { ok: false; error: unknown }): T {
  if (!res.ok) throw new Error(`Expected ok, got err: ${String(res.error)}`);
  return res.value;
}

function firstRow(csv: string) {
  const table = mustOk(parseCsvText(csv));
  const row = table.rows[0];
  if (row === undefined) throw new Error('Missing row');
  return { table, row };
}

describe('parseCsvRow goal_id (story 110)', () => {
  const header = 'id,account,amount,currency,date,kind,direction,status,goal_id';

  it('keeps the goal_id of a row', () => {
    const { table, row } = firstRow(
      `${header}\ne1,Cash,-5.00,USD,2026-01-02,standard,outflow,posted,g1`,
    );
    const parsed = mustOk(parseCsvRow(row, { headers: table.headers, format: 'v1' }));
    expect(parsed.goalId).toBe('g1');
  });

  it('reads a blank goal_id as no Goal', () => {
    const { table, row } = firstRow(
      `${header}\ne1,Cash,-5.00,USD,2026-01-02,standard,outflow,posted,`,
    );
    const parsed = mustOk(parseCsvRow(row, { headers: table.headers, format: 'v1' }));
    expect(parsed.goalId).toBeNull();
  });

  it('reads no Goal from a bank statement', () => {
    const { table, row } = firstRow('Date,Title,Amount,goal_id\n2026-01-02,Cafe,-5.00,g1');
    const parsed = mustOk(
      parseCsvRow(row, {
        headers: table.headers,
        format: 'bank',
        bankMap: detectCsvFormat(table).bankMap,
      }),
    );
    expect(parsed.goalId).toBeNull();
  });
});
