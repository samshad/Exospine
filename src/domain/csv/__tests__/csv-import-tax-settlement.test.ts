import { describe, expect, it } from 'vitest';

import { utcMillis } from '../../dates/instant';
import { applyImportEdits, buildImportPlan } from '../csv-import-plan';
import { parseCsvText } from '../csv-rfc4180';
import { defaultCash, homeBook, mustOk, usd } from './csv-import-plan-fixtures';

const HEADER = 'id,account,amount,currency,date,kind,direction,status,schedule_kind';
const ZERO = 'Enter an amount above zero';

/** The plan of these rows, into the one Cash Account the device has. */
function planOf(...rows: string[]) {
  let seq = 0;
  return buildImportPlan({
    table: mustOk(parseCsvText([HEADER, ...rows].join('\n'))),
    format: 'v1',
    existingBooks: [homeBook],
    existingAccounts: [defaultCash],
    existingCategories: [],
    existingEntryIds: new Set(),
    existingBudgets: [],
    existingGoals: [],
    mainCurrency: usd,
    now: utcMillis(9000),
    generateId: () => `gen-${String(++seq)}`,
  });
}

const row = (id: string, amount: string, kind: string, status = 'posted', account = 'Cash') =>
  `${id},${account},${amount},USD,2026-01-02,${kind},outflow,${status},`;

describe('a CSV row of a tax payment with an amount of 0 (#706)', () => {
  it('is refused with its row number, and the other rows are kept', () => {
    const plan = planOf(
      row('a', '-5.00', 'tax_settlement'),
      row('b', '0.00', 'tax_settlement'),
      row('c', '-7.00', 'standard'),
    );

    expect(plan.entriesToSave.map((e) => e.id)).toEqual(['a', 'c']);
    expect(plan.skippedRows).toEqual([`Row 3: ${ZERO}`]);
    expect(plan.counts).toMatchObject({ entriesToSave: 2, rowsSkipped: 1 });
  });

  it('creates no Account for that row alone, also after the person edits the plan', () => {
    const plan = planOf(row('b', '0.00', 'tax_settlement', 'posted', 'Elsewhere'));

    for (const checked of [plan, applyImportEdits(plan, {})]) {
      expect(checked.entriesToSave).toEqual([]);
      expect(checked.accountsToCreate).toEqual([]);
      expect(checked.skippedRows).toEqual([`Row 2: ${ZERO}`]);
    }
  });

  it('is refused too when the row names no currency', () => {
    const plan = planOf('b,Cash,0,,2026-01-02,tax_settlement,outflow,posted,');

    expect(plan.entriesToSave).toEqual([]);
    expect(plan.skippedRows).toEqual([`Row 2: ${ZERO}`]);
  });

  it('leaves a normal row of 0 as it was read', () => {
    const plan = planOf(row('z', '0.00', 'standard'));

    expect(plan.entriesToSave).toMatchObject([{ id: 'z', amount: 0 }]);
    expect(plan.skippedRows).toEqual([]);
  });
});

describe('a CSV row of a tax payment with a schedule (#706)', () => {
  it('is refused while it waits', () => {
    const plan = planOf(row('w', '-5.00', 'tax_settlement', 'scheduled'));

    expect(plan.entriesToSave).toEqual([]);
    expect(plan.skippedRows).toEqual(["Row 2: A tax payment or refund can't be scheduled"]);
  });

  it('is refused when skipped, which it can never be', () => {
    const plan = planOf(
      row('a', '-5.00', 'standard'),
      row('s', '-5.00', 'tax_settlement', 'skipped'),
    );

    expect(plan.entriesToSave.map((e) => e.id)).toEqual(['a']);
    expect(plan.skippedRows).toEqual(["Row 3: A tax payment or refund can't be scheduled"]);
  });

  it('loses the schedule when paid, and both notes show beside a Balance Correction', () => {
    const plan = planOf(
      `${row('t', '-5.00', 'tax_settlement')}upcoming`,
      `${row('c', '-5.00', 'balance_correction')}upcoming`,
    );

    expect(plan.entriesToSave.map((e) => e.scheduleKind)).toEqual([null, null]);
    expect(plan.notes).toEqual(
      expect.arrayContaining([
        'Tax payments and refunds will be imported without their schedule',
        'Balance corrections will be imported without their schedule',
      ]),
    );
  });
});
