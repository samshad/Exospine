import { describe, expect, it } from 'vitest';
import { parseAccountId, type Account } from '../../accounts/account';
import { HOME_BOOK_ID, parseBookId, type Book } from '../../books/book';
import { utcMillis } from '../../dates/instant';
import { parseCurrencyCode } from '../../money/currency-code';
import {
  applyImportEdits,
  buildImportPlan,
  detectCsvFormat,
  parseCsvText,
  type ImportPlan,
} from '../index';

function mustOk<T>(res: { ok: true; value: T } | { ok: false; error: unknown }): T {
  if (!res.ok) throw new Error(`Expected ok, got err: ${String(res.error)}`);
  return res.value;
}

const usd = mustOk(parseCurrencyCode('USD'));
const eur = mustOk(parseCurrencyCode('EUR'));
const accId = (id: string) => mustOk(parseAccountId(id));

function account(id: string, name: string, over: Partial<Account> = {}): Account {
  return {
    id: accId(id),
    name,
    type: 'cash',
    last4: null,
    currency: usd,
    defaultBookId: HOME_BOOK_ID,
    colour: null,
    sortOrder: 0,
    isDefault: false,
    isClosed: false,
    ...over,
  };
}

const accounts = [
  account('acc-cash', 'Cash', { isDefault: true }),
  account('acc-bank', 'Bank'),
  account('acc-eur', 'Euro', { currency: eur }),
  account('acc-old', 'Old', { isClosed: true }),
];

const oldBiz: Book = {
  id: mustOk(parseBookId('book-arch')),
  name: 'Old Biz',
  kind: 'business',
  colour: null,
  icon: null,
  sortOrder: 1,
  isDefault: false,
  isArchived: true,
};

function planFor(lines: readonly string[]): ImportPlan {
  const table = mustOk(parseCsvText(lines.join('\n')));
  const { format, bankMap } = detectCsvFormat(table);
  let seq = 0;
  return buildImportPlan({
    table,
    format,
    ...(format === 'bank' ? { bankMap } : {}),
    existingBooks: [oldBiz],
    existingAccounts: accounts,
    existingCategories: [],
    existingEntryIds: new Set(),
    existingBudgets: [],
    existingGoals: [],
    mainCurrency: usd,
    now: utcMillis(1000),
    generateId: () => `gen-${String(++seq)}`,
  });
}

const head = 'account,amount,currency,date,kind,direction,pair_id';
const halves = (first: string, second: string) => planFor([head, first, second]);
const out = 'Cash,-20.00,USD,2026-03-01,transfer,outflow,p1';
const into = 'Bank,20.00,USD,2026-03-01,transfer,inflow,p1';
const facts = (plan: ImportPlan) => ({
  saved: plan.entriesToSave.map((e) => e.amount),
  groups: new Set(plan.entriesToSave.map((e) => e.transferGroup)).size,
  oneSided: plan.counts.oneSidedTransfers,
  skipped: plan.counts.rowsSkipped,
});
const mismatch = (row: number) =>
  `Row ${String(row)}: Transfer halves must be in the same currency and opposite directions`;
const loneHalf = { saved: [2000], groups: 1, oneSided: 1, skipped: 1 };

describe('Transfer halves, one fault each (#693 item 13)', () => {
  it.each([
    { name: 'two currencies', second: 'Euro,20.00,EUR,2026-03-01,transfer,inflow,p1' },
    { name: 'one direction', second: 'Bank,-20.00,USD,2026-03-01,transfer,outflow,p1' },
  ])('skips the second half: $name', ({ second }) => {
    const plan = halves(out, second);
    expect(facts(plan)).toEqual(loneHalf);
    expect(plan.skippedRows).toEqual([mismatch(3)]);
  });

  it.each([
    {
      name: 'different amounts',
      second: 'Bank,25.00,USD,2026-03-01,transfer,inflow,p1',
      amount: 2500,
    },
    { name: 'one Account', second: 'Cash,20.00,USD,2026-03-01,transfer,inflow,p1', amount: 2000 },
  ])('keeps two one-sided Transfers: $name', ({ second, amount }) => {
    const plan = halves(out, second);
    expect(facts(plan)).toEqual({ saved: [2000, amount], groups: 2, oneSided: 2, skipped: 0 });
  });

  it('splits a pair whose currencies differ after an Account is changed in Import Check', () => {
    const plan = halves(out.replace('USD', ''), 'Bank,20.00,,2026-03-01,transfer,inflow,p1');
    expect(facts(plan)).toEqual({ saved: [2000, 2000], groups: 1, oneSided: 0, skipped: 0 });
    const key = plan.accountMappings.find((m) => m.label === 'Bank')?.key ?? '';
    const edited = applyImportEdits(plan, { accountMappings: { [key]: accId('acc-eur') } });
    expect(facts(edited)).toEqual({ saved: [2000, 2000], groups: 2, oneSided: 2, skipped: 0 });
  });
});

describe('the good half of a pair with a bad half (#693)', () => {
  const unreadable = 'Cash,12.505,,2026-03-01,transfer,inflow,p1';

  it.each([
    { name: 'the first', lines: [unreadable, 'Cash,20.00,,2026-03-02,transfer,inflow,p1'] },
    { name: 'the second', lines: ['Cash,20.00,,2026-03-02,transfer,inflow,p1', unreadable] },
    { name: 'the first of a right pair', lines: [unreadable.replace('inflow', 'outflow'), into] },
    {
      name: 'the second of a right pair',
      lines: [out, 'Bank,12.505,,2026-03-01,transfer,inflow,p1'],
    },
  ])('saves the other half when $name cannot be read', ({ lines }) => {
    const plan = planFor([head, ...lines]);
    expect(facts(plan)).toEqual(loneHalf);
    expect(plan.skippedRows).toHaveLength(1);
    expect(plan.skippedRows[0]).not.toContain('Transfer halves');
  });

  it.each(['Euro', 'Cash'])(
    'saves the second half when Import Check makes the first one bad (%s half stays)',
    (kept) => {
      const rows = [out, 'Euro,20.00,EUR,2026-03-01,transfer,inflow,p1'];
      const plan = planFor([head, ...(kept === 'Euro' ? rows : [...rows].reverse())]);
      const broken = kept === 'Euro' ? 'Cash' : 'Euro';
      const key = plan.accountMappings.find((m) => m.label === broken)?.key ?? '';
      const target = accId(kept === 'Euro' ? 'acc-eur' : 'acc-cash');
      const edited = applyImportEdits(plan, { accountMappings: { [key]: target } });
      expect(facts(edited)).toEqual(loneHalf);
      expect(edited.entriesToSave.map((e) => e.accountId)).toEqual([target]);
      expect(edited.skippedRows).toEqual([expect.stringContaining('Currency differs')]);
    },
  );

  it('saves each good row of three with one pair_id once, on its own side', () => {
    const plan = planFor([head, out, 'Euro,20.00,EUR,2026-03-01,transfer,inflow,p1', into]);
    const key = plan.accountMappings.find((m) => m.label === 'Cash')?.key ?? '';
    const edited = applyImportEdits(plan, { accountMappings: { [key]: accId('acc-eur') } });
    expect(facts(edited)).toEqual({ saved: [2000, 2000], groups: 2, oneSided: 2, skipped: 1 });
    expect(edited.entriesToSave.map((e) => [e.accountId, e.direction, e.currency])).toEqual([
      ['acc-eur', 'inflow', 'EUR'],
      ['acc-bank', 'inflow', 'USD'],
    ]);
  });

  it('saves nothing and counts no missing half when both are bad', () => {
    const plan = halves(unreadable, unreadable);
    expect(facts(plan)).toEqual({ saved: [], groups: 0, oneSided: 0, skipped: 2 });
  });

  it('saves two good halves as one Transfer', () => {
    const plan = halves(out, into);
    expect(facts(plan)).toEqual({ saved: [2000, 2000], groups: 1, oneSided: 0, skipped: 0 });
    expect(plan.entriesToSave.map((e) => e.direction)).toEqual(['outflow', 'inflow']);
  });

  it('lists the mismatched half after the reasons found per row', () => {
    const plan = planFor([
      head,
      out,
      'Bank,-20.00,USD,2026-03-01,transfer,outflow,p1',
      unreadable.replace('p1', 'p2'),
    ]);
    expect(plan.skippedRows).toEqual([expect.stringContaining('Row 4'), mismatch(3)]);
  });

  it('saves the good half of an older file', () => {
    const plan = planFor([
      'id,account,amount,date,paid,pair_id',
      'a,Cash,12.505,2026-03-01,true,b',
      'b,Cash,20.00,2026-03-01,true,a',
    ]);
    expect(plan.format).toBe('pre-v1');
    expect(facts(plan)).toEqual(loneHalf);
  });
});

describe('the counts and notes of a skipped mismatched half (#693)', () => {
  const rich = 'account,amount,currency,date,kind,direction,pair_id,book,goal_id';
  const first = 'Cash,-20.00,USD,2026-03-01,transfer,outflow,p1,Home,';
  const second = 'Old,-20.00,USD,2026-03-01,transfer,outflow,p1,Old Biz,gone';

  it('does not count a half that is not saved', () => {
    const plan = planFor([rich, first, second]);
    expect(plan.counts).toMatchObject({
      entriesToSave: 1,
      intoClosedAccounts: 0,
      archivedBooks: 0,
      oneSidedTransfers: 1,
      rowsSkipped: 1,
    });
    expect(plan.notes).toEqual([]);
  });

  it('counts the second half when it is the one that is saved', () => {
    const plan = planFor([
      rich,
      'Cash,12.505,,2026-03-01,transfer,outflow,p1,Home,',
      second.replace('USD', ''),
    ]);
    expect(plan.counts).toMatchObject({
      entriesToSave: 1,
      intoClosedAccounts: 1,
      archivedBooks: 1,
      oneSidedTransfers: 1,
      rowsSkipped: 1,
    });
    expect(plan.notes).toEqual(['Dropped unsupported links: goal_id']);
  });
});
