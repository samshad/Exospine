import { describe, expect, it } from 'vitest';
import { parseAccountId, type Account } from '../../accounts/account';
import { HOME_BOOK_ID } from '../../books/book';
import { parseCategoryId, type Category } from '../../categories/category';
import { utcMillis } from '../../dates/instant';
import { parseCurrencyCode } from '../../money/currency-code';
import { nameKey } from '../../name-key';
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

const cash: Account = {
  id: mustOk(parseAccountId('acc-cash')),
  name: 'Cash',
  type: 'cash',
  last4: null,
  currency: usd,
  defaultBookId: HOME_BOOK_ID,
  colour: null,
  sortOrder: 0,
  isDefault: true,
  isClosed: false,
};
const euro: Account = {
  ...cash,
  id: mustOk(parseAccountId('acc-eur')),
  name: 'Euro',
  currency: eur,
  isDefault: false,
};
const salary: Category = {
  id: mustOk(parseCategoryId('cat-salary')),
  name: 'Salary',
  kind: 'income',
  parentId: null,
  colour: null,
  icon: null,
  emoji: null,
  sortOrder: 1,
  isArchived: false,
};

function planFor(lines: readonly string[]): ImportPlan {
  const table = mustOk(parseCsvText(lines.join('\n')));
  const { format, bankMap } = detectCsvFormat(table);
  let seq = 0;
  return buildImportPlan({
    table,
    format,
    ...(format === 'bank' ? { bankMap } : {}),
    existingBooks: [],
    existingAccounts: [cash, euro],
    existingCategories: [salary],
    existingEntryIds: new Set(),
    existingBudgets: [],
    existingGoals: [],
    mainCurrency: usd,
    now: utcMillis(1000),
    generateId: () => `gen-${String(++seq)}`,
  });
}

const kinds = (plan: ImportPlan) => plan.categoriesToCreate.map((c) => c.kind);
const bankKinds = (rows: readonly string[]) =>
  kinds(planFor(['Date,Description,Amount,Category', ...rows]));
const HEAD = 'account,amount,currency,date,kind,category name,category_kind';
const NOTE = 'Uncategorized rows defaulted to Other Expense / Other Income';

describe('one Category name with two Kinds in the file (#693)', () => {
  it('uses the existing Category when the file names the other Kind', () => {
    const plan = planFor([HEAD, 'Cash,-5.00,USD,2026-03-01,standard,Salary,expense']);
    expect(plan.entriesToSave.map((e) => e.categoryId)).toEqual([salary.id]);
    expect([plan.newCategories, plan.notes]).toEqual([[], []]);
  });

  it('makes one new Category, with the first Kind the file names', () => {
    const rows = [
      '-20.00,USD,2026-03-01,standard,Gifts,expense',
      '50.00,USD,2026-03-02,standard,Gifts,income',
    ];
    const plan = planFor([HEAD, ...rows.map((row) => `Cash,${row}`)]);
    expect(kinds(plan)).toEqual(['expense']);
    expect(new Set(plan.entriesToSave.map((e) => e.categoryId)).size).toBe(1);
  });
});

describe('the guessed Kind of a new Category (#693 item 9)', () => {
  it('takes the bigger side of money in one currency', () => {
    expect(
      bankKinds([
        '2026-03-01,Invoice,5000.00,Consulting',
        '2026-03-02,Paper,-20.00,Consulting',
        '2026-03-03,Pens,-15.00,Consulting',
      ]),
    ).toEqual(['income']);
  });

  it('leaves out rows that are not saved', () => {
    expect(
      bankKinds([
        '2026-03-01,Unreadable,1.005,Consulting',
        '2026-03-02,Unreadable,1.005,Consulting',
        '2026-03-03,Pens,-15.00,Consulting',
      ]),
    ).toEqual(['expense']);
  });

  it('is Expense on a tie', () => {
    expect(
      bankKinds(['2026-03-01,In,20.00,Consulting', '2026-03-02,Out,-20.00,Consulting']),
    ).toEqual(['expense']);
  });

  it('adds no money for a zero amount', () => {
    const plan = planFor([
      'Date,Description,Amount,Category',
      '2026-03-01,Free,0.00,Consulting',
      '2026-03-02,Free,0.00,Consulting',
      '2026-03-03,Pens,-1.00,Consulting',
    ]);
    expect(plan.entriesToSave).toHaveLength(3);
    expect(kinds(plan)).toEqual(['expense']);
  });

  it('counts rows when the money of both sides is equal', () => {
    const plan = planFor(['Date,Description,Amount', '2026-03-01,Free,0.00', '2026-03-02,Free,0']);
    expect(plan.categoriesToCreate).toMatchObject([{ name: 'Other Income', kind: 'income' }]);
    expect(plan.entriesToSave.map((e) => e.direction)).toEqual(['inflow', 'inflow']);
  });

  it('makes no Category when all its rows are skipped', () => {
    expect(bankKinds(['2026-03-01,Unreadable,1.005,Consulting'])).toEqual([]);
  });

  it('leaves an existing Category as it is', () => {
    const plan = planFor(['Date,Description,Amount,Category', '2026-03-01,Back,-9000.00,Salary']);
    expect(plan.categoriesToCreate).toEqual([]);
    expect(plan.entriesToSave.map((e) => e.categoryId)).toEqual([salary.id]);
  });

  it('does not count the money of Transfer halves', () => {
    const plan = planFor([
      'account,amount,currency,date,kind,category name,pair_id',
      'Cash,-900.00,USD,2026-03-01,transfer,Moves,p1',
      'Euro,900.00,EUR,2026-03-01,transfer,Moves,p1',
      'Cash,900.00,USD,2026-03-01,transfer,Moves,p2',
      'Cash,-20.00,USD,2026-03-01,standard,Moves,',
    ]);
    expect(kinds(plan)).toEqual(['expense']);
  });

  it('counts rows, not money, when the Entries are in several currencies', () => {
    const plan = planFor([
      HEAD,
      'Cash,5000.00,USD,2026-03-01,standard,Consulting,',
      'Euro,-1.00,EUR,2026-03-02,standard,Consulting,',
      'Euro,-1.00,EUR,2026-03-03,standard,Consulting,',
    ]);
    expect(kinds(plan)).toEqual(['expense']);
  });

  const threeRows = [
    'account,amount,currency,date,kind,category name,subcategory name,category_kind',
    'Cash,5000.00,,2026-03-01,standard,Consulting,Design,',
    'Bank,-1.00,,2026-03-02,standard,Consulting,,',
    'Bank,-1.00,,2026-03-03,standard,Consulting,,',
  ];
  const bankKey = (plan: ImportPlan) =>
    plan.accountMappings.find((m) => m.label === 'Bank')?.key ?? '';

  it('guesses again after an Account is changed in Import Check', () => {
    const plan = planFor(threeRows);
    expect(kinds(plan)).toEqual(['income', 'income']);
    const edited = applyImportEdits(plan, { accountMappings: { [bankKey(plan)]: euro.id } });
    expect(kinds(edited)).toEqual(['expense', 'expense']);
  });

  it('keeps the Kind the person chose over the guess', () => {
    const plan = planFor(threeRows);
    const name = plan.newCategories.find((c) => c.parentId === null)?.name ?? '';
    const chosen = applyImportEdits(plan, { categoryKinds: { [nameKey(name)]: 'expense' } });
    expect(kinds(chosen)).toEqual(['expense', 'expense']);
    const moved = applyImportEdits(chosen, { accountMappings: { [bankKey(plan)]: cash.id } });
    expect(kinds(moved)).toEqual(['expense', 'expense']);
  });

  it('gives a choice to the main Category, never to a Subcategory of the same name', () => {
    const plan = planFor([
      'account,amount,currency,date,kind,category name,subcategory name',
      'Cash,5.00,USD,2026-03-01,standard,Fuel,Car',
      'Cash,5.00,USD,2026-03-02,standard,Car,',
    ]);
    const chosen = applyImportEdits(plan, { categoryKinds: { car: 'expense' } });
    expect(chosen.categoriesToCreate.map((c) => [c.name, c.parentId === null, c.kind])).toEqual([
      ['Fuel', true, 'income'],
      ['Car', true, 'expense'],
      ['Car', false, 'income'],
    ]);
  });

  it('reads no choice from a Category named "Constructor"', () => {
    const plan = planFor([HEAD, 'Cash,5.00,USD,2026-03-01,standard,Constructor,']);
    expect(kinds(plan)).toEqual(['income']);
  });

  it('keeps the Kind the file names over the guess', () => {
    const plan = planFor([
      HEAD,
      'Cash,-5.00,USD,2026-03-01,standard,Refunds,',
      'Cash,-20.00,USD,2026-03-02,standard,Refunds,income',
      'Cash,50.00,USD,2026-03-03,standard,Fees,expense',
    ]);
    expect(kinds(plan)).toEqual(['income', 'expense']);
  });
});

describe('the "Uncategorized rows" note (#693)', () => {
  it('is not there when every such row is skipped', () => {
    const plan = planFor(['Date,Description,Amount', '2026-03-01,Hotel,1.005']);
    expect(plan.entriesToSave).toEqual([]);
    expect(plan.notes).toEqual([]);
  });

  it('is there when one such row is saved, before the dropped links', () => {
    const plan = planFor([
      'account,amount,currency,date,kind,category name,goal_id',
      'Cash,-20.00,USD,2026-03-01,standard,,gone',
    ]);
    expect(plan.notes).toEqual([NOTE, 'Dropped unsupported links: goal_id']);
  });
});
