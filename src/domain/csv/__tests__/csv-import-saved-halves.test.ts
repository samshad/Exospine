import { describe, expect, it } from 'vitest';
import { parseAccountId, type Account } from '../../accounts/account';
import { HOME_BOOK_ID } from '../../books/book';
import { utcMillis } from '../../dates/instant';
import { parseCurrencyCode } from '../../money/currency-code';
import {
  applyImportEdits,
  buildImportPlan,
  detectCsvFormat,
  parseCsvText,
  type BuildImportPlanInput,
  type ImportPlan,
} from '../index';

function mustOk<T>(res: { ok: true; value: T } | { ok: false; error: unknown }): T {
  if (!res.ok) throw new Error(`Expected ok, got err: ${String(res.error)}`);
  return res.value;
}

const usd = mustOk(parseCurrencyCode('USD'));

const account = (id: string, name: string): Account => ({
  id: mustOk(parseAccountId(id)),
  name,
  type: 'cash',
  last4: null,
  currency: usd,
  defaultBookId: HOME_BOOK_ID,
  colour: null,
  sortOrder: 0,
  isDefault: false,
  isClosed: false,
});

const eur = mustOk(parseCurrencyCode('EUR'));

const accounts = [
  account('acc-cash', 'Cash'),
  account('acc-bank', 'Bank'),
  { ...account('acc-eur', 'Euro'), currency: eur },
];

const head = 'account,amount,currency,date,kind,direction,pair_id,loan_id,goal_id';

type Saved = NonNullable<BuildImportPlanInput['existingTransferHalves']>[number];

/** The out half of `p1` as the device has it: 20.00 USD from Cash. */
const saved: Saved = {
  transferGroup: 'p1',
  direction: 'outflow',
  amount: 2000 as Saved['amount'],
  currency: usd,
  accountId: mustOk(parseAccountId('acc-cash')),
  goalId: null,
  goalTakesOut: false,
};

function planFor(lines: readonly string[], halves: readonly Saved[] = []): ImportPlan {
  const table = mustOk(parseCsvText([head, ...lines].join('\n')));
  let seq = 0;
  return buildImportPlan({
    table,
    format: detectCsvFormat(table).format,
    existingBooks: [],
    existingAccounts: accounts,
    existingCategories: [],
    existingEntryIds: new Set(),
    existingBudgets: [],
    existingGoals: [
      { id: 'g1', currency: usd },
      { id: 'g2', currency: usd },
    ],
    existingTransferHalves: halves,
    mainCurrency: usd,
    now: utcMillis(1000),
    generateId: () => `gen-${String(++seq)}`,
  });
}

describe('the note about dropped links (#693 item 19)', () => {
  const note = 'Dropped unsupported links: loan_id';
  const good = 'Cash,-20.00,USD,2026-03-01,standard,outflow,,';

  it('names a link of a row that is saved', () => {
    const plan = planFor(['Cash,-20.00,USD,2026-03-01,standard,outflow,,loan-1']);
    expect(plan.notes).toContain(note);
  });

  it('names no link of a row that is skipped once its Account is known', () => {
    const plan = planFor([good, 'Bank,-12.505,,2026-03-01,standard,outflow,,loan-1']);
    expect(plan.counts).toMatchObject({ entriesToSave: 1, rowsSkipped: 1 });
    expect(plan.notes).not.toContain(note);
  });

  it('names no link of a half that the settling leaves out', () => {
    const plan = planFor([
      'Cash,-20.00,USD,2026-03-01,transfer,outflow,p1,',
      'Bank,-20.00,USD,2026-03-01,transfer,outflow,p1,loan-1',
    ]);
    expect(plan.counts).toMatchObject({ entriesToSave: 1, rowsSkipped: 1 });
    expect(plan.notes).not.toContain(note);
  });
});

describe('a half that comes to a saved Transfer (#693 item 18)', () => {
  const skipped = 'Row 2: Transfer halves must be in the same currency and opposite directions';
  const split =
    'Row 2: the two sides of this transfer do not match; kept as two separate transfers';
  const third = 'Row 2: Transfer group already has two halves; started a new transfer';
  const into = 'Bank,20.00,USD,2026-03-01,transfer,inflow,p1,,';

  it('joins a saved half that it fits, and is not missing its other half', () => {
    const plan = planFor([into], [saved]);
    expect(plan.entriesToSave[0]?.transferGroup).toBe('p1');
    expect(plan.counts.oneSidedTransfers).toBe(0);
    expect(plan.notes).toEqual([]);
  });

  it.each([
    ['the same direction', 'Bank,-20.00,USD,2026-03-01,transfer,outflow,p1,,'],
    ['another currency', 'Euro,20.00,EUR,2026-03-01,transfer,inflow,p1,,'],
  ])('is skipped with %s', (_, line) => {
    const plan = planFor([line], [saved]);
    expect(plan.skippedRows).toEqual([skipped]);
    expect(plan.counts).toMatchObject({ entriesToSave: 0, oneSidedTransfers: 0 });
  });

  it.each([
    ['another amount', 'Bank,25.00,USD,2026-03-01,transfer,inflow,p1,,'],
    ['the same Account', 'Cash,20.00,USD,2026-03-01,transfer,inflow,p1,,'],
    ['no currency of its own', 'Euro,20.00,,2026-03-01,transfer,inflow,p1,,'],
  ])('gets a group of its own with %s', (_, line) => {
    const plan = planFor([line], [saved]);
    expect(plan.entriesToSave[0]?.transferGroup).not.toBe('p1');
    expect(plan.notes).toEqual([split]);
    expect(plan.counts.oneSidedTransfers).toBe(1);
  });

  it('is checked again after another Account is picked', () => {
    const plan = planFor([into], [saved]);
    const key = plan.accountMappings[0]?.key ?? '';
    const moved = applyImportEdits(plan, {
      accountMappings: { [key]: mustOk(parseAccountId('acc-cash')) },
    });
    expect(moved.entriesToSave[0]?.transferGroup).not.toBe('p1');
    expect(moved.notes).toEqual([split]);
  });

  it('is never the third of a saved Transfer', () => {
    const plan = planFor([into], [saved, { ...saved, direction: 'inflow' }]);
    expect(plan.entriesToSave[0]?.transferGroup).not.toBe('p1');
    expect(plan.notes).toEqual([third]);
    expect(plan.counts.oneSidedTransfers).toBe(1);
  });

  it('lets one of two new rows join, never both', () => {
    const plan = planFor([into, into], [saved]);
    const [first, second] = plan.entriesToSave;
    expect(first?.transferGroup).toBe('p1');
    expect(second?.transferGroup).not.toBe('p1');
    expect(plan.counts.oneSidedTransfers).toBe(1);
  });

  it('loses its own Goal when the saved half has another', () => {
    const line = 'Bank,20.00,USD,2026-03-01,transfer,inflow,p1,,g2';
    const plan = planFor([line], [{ ...saved, goalId: 'g1' }]);
    expect(plan.entriesToSave[0]).toMatchObject({ transferGroup: 'p1', goalId: null });
    expect(plan.notes).toEqual(['Dropped unsupported links: goal_id']);
  });

  it('is not counted when it is skipped once its Account is known', () => {
    const plan = planFor(['Bank,12.505,,2026-03-01,transfer,inflow,p1,,'], [saved]);
    expect(plan.counts).toMatchObject({ entriesToSave: 0, oneSidedTransfers: 0 });
  });
});
