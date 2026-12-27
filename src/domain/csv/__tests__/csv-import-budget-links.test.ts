import { describe, expect, it } from 'vitest';
import { parseAccountId, type Account } from '../../accounts/account';
import { HOME_BOOK_ID, type Book } from '../../books/book';
import type { Category } from '../../categories/category';
import { STARTER_CATEGORIES } from '../../categories/starter-categories';
import { utcMillis } from '../../dates/instant';
import { parseCurrencyCode } from '../../money/currency-code';
import { buildImportPlan, parseCsvText } from '../index';
import type { ImportBudget, ImportGoal } from '../csv-import-types';

function mustOk<T>(res: { ok: true; value: T } | { ok: false; error: unknown }): T {
  if (!res.ok) throw new Error(`Expected ok, got err: ${String(res.error)}`);
  return res.value;
}

const usd = mustOk(parseCurrencyCode('USD'));
const cad = mustOk(parseCurrencyCode('CAD'));

const cash: Account = {
  id: mustOk(parseAccountId('default')),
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
const home: Book = {
  id: HOME_BOOK_ID,
  name: 'Home',
  kind: 'personal',
  colour: null,
  icon: null,
  sortOrder: 0,
  isDefault: true,
  isArchived: false,
};
const cats: Category[] = STARTER_CATEGORIES.map((s) => ({
  id: s.id,
  name: s.name,
  kind: s.kind,
  parentId: null,
  colour: null,
  icon: null,
  emoji: null,
  sortOrder: s.sortOrder,
  isArchived: false,
}));

const HEADER =
  'id,account,amount,currency,date,kind,direction,status,category name,loan_id,goal_id,budget_id,excluded_budget_ids';

function plan(rows: string[], budgets: ImportBudget[], goals: ImportGoal[] = []) {
  const table = mustOk(parseCsvText([HEADER, ...rows].join('\n')));
  return buildImportPlan({
    table,
    format: 'v1',
    existingBooks: [home],
    existingAccounts: [cash],
    existingCategories: cats,
    existingEntryIds: new Set(),
    existingBudgets: budgets,
    existingGoals: goals,
    mainCurrency: usd,
    now: utcMillis(1),
    generateId: () => 'gen',
  });
}

const note = (p: ReturnType<typeof plan>) =>
  p.notes.find((n) => n.startsWith('Dropped unsupported links'));

describe('CSV import Budget links (story 96)', () => {
  it('keeps a Budget that exists and shares the Entry currency, with its excluded Budgets', () => {
    const p = plan(
      ['e1,Cash,-5.00,USD,2026-01-02,standard,outflow,posted,Dining,,,b1,"b2, b3"'],
      [
        { id: 'b1', currency: usd, kind: 'automatic' },
        { id: 'b2', currency: cad, kind: 'automatic' },
        { id: 'b3', currency: usd, kind: 'automatic' },
      ],
    );
    const e = p.entriesToSave[0];
    expect(e?.manualBudgetId).toBe('b1');
    expect(e?.excludedBudgetIds).toEqual(['b2', 'b3']);
    expect(note(p)).toBeUndefined();
  });

  it('drops a Budget that is missing or uses another currency, and lists it', () => {
    const missing = plan(['e1,Cash,-5.00,USD,2026-01-02,standard,outflow,posted,Dining,,,b9,'], []);
    expect(missing.entriesToSave[0]?.manualBudgetId).toBeNull();
    expect(note(missing)).toBe('Dropped unsupported links: budget_id');

    const wrong = plan(
      ['e1,Cash,-5.00,USD,2026-01-02,standard,outflow,posted,Dining,,,b1,'],
      [{ id: 'b1', currency: cad, kind: 'automatic' }],
    );
    expect(wrong.entriesToSave[0]?.manualBudgetId).toBeNull();
    expect(note(wrong)).toBe('Dropped unsupported links: budget_id');
  });

  it('drops excluded ids that name no Budget, keeps the rest, keeps the Goal and still drops loan_id', () => {
    const p = plan(
      ['e1,Cash,-5.00,USD,2026-01-02,standard,outflow,posted,Dining,l1,g1,,"b1,zz"'],
      [{ id: 'b1', currency: usd, kind: 'automatic' }],
      [{ id: 'g1', currency: usd }],
    );
    expect(p.entriesToSave[0]?.goalId).toBe('g1');
    expect(p.entriesToSave[0]?.excludedBudgetIds).toEqual(['b1']);
    expect(p.entriesToSave[0]?.loanId).toBeNull();
    expect(note(p)).toBe('Dropped unsupported links: loan_id, excluded_budget_ids');
  });

  it('drops every Budget link when no Budgets are known', () => {
    const p = plan(['e1,Cash,-5.00,USD,2026-01-02,standard,outflow,posted,Dining,,,b1,b2'], []);
    expect(p.entriesToSave[0]?.manualBudgetId).toBeNull();
    expect(p.entriesToSave[0]?.excludedBudgetIds).toEqual([]);
    expect(note(p)).toBe('Dropped unsupported links: budget_id, excluded_budget_ids');
  });

  it('drops Budget links on a Balance Correction, which only Standard Entries carry', () => {
    const p = plan(
      ['e1,Cash,-5.00,USD,2026-01-02,balance_correction,outflow,posted,,,,b1,b1'],
      [{ id: 'b1', currency: usd, kind: 'automatic' }],
    );
    expect(p.entriesToSave[0]?.kind).toBe('balance-correction');
    expect(p.entriesToSave[0]?.manualBudgetId).toBeNull();
    expect(p.entriesToSave[0]?.excludedBudgetIds).toEqual([]);
    expect(note(p)).toBe('Dropped unsupported links: budget_id, excluded_budget_ids');
  });

  it('drops an excluded id that names a Manual Budget, keeps the Automatic one (02 section 3)', () => {
    const p = plan(
      ['e1,Cash,-5.00,USD,2026-01-02,standard,outflow,posted,Dining,,,,"auto,manual"'],
      [
        { id: 'auto', currency: usd, kind: 'automatic' },
        { id: 'manual', currency: usd, kind: 'manual' },
      ],
    );
    expect(p.entriesToSave[0]?.excludedBudgetIds).toEqual(['auto']);
    expect(note(p)).toBe('Dropped unsupported links: excluded_budget_ids');
  });
});

describe('CSV import Goal links (story 110)', () => {
  const row = (kind: string) => `e1,Cash,-5.00,USD,2026-01-02,${kind},outflow,posted,Dining,,g1,,`;

  it('keeps a Goal that exists in the Entry currency on a Standard row', () => {
    const p = plan([row('standard')], [], [{ id: 'g1', currency: usd }]);
    expect(p.entriesToSave[0]?.goalId).toBe('g1');
    expect(note(p)).toBeUndefined();
  });

  it('drops a Goal that is missing, and lists it', () => {
    const p = plan([row('standard')], []);
    expect(p.entriesToSave[0]?.goalId).toBeNull();
    expect(note(p)).toBe('Dropped unsupported links: goal_id');
  });

  it('drops a Goal in another currency, and lists it', () => {
    const p = plan([row('standard')], [], [{ id: 'g1', currency: cad }]);
    expect(p.entriesToSave[0]?.goalId).toBeNull();
    expect(note(p)).toBe('Dropped unsupported links: goal_id');
  });

  it('drops a Goal on a Balance Correction, which carries no Goal link', () => {
    const p = plan([row('balance_correction')], [], [{ id: 'g1', currency: usd }]);
    expect(p.entriesToSave[0]?.kind).toBe('balance-correction');
    expect(p.entriesToSave[0]?.goalId).toBeNull();
    expect(note(p)).toBe('Dropped unsupported links: goal_id');
  });

  it('keeps a Goal on a Transfer row', () => {
    const p = plan([row('transfer')], [], [{ id: 'g1', currency: usd }]);
    expect(p.entriesToSave[0]?.kind).toBe('transfer');
    expect(p.entriesToSave[0]?.goalId).toBe('g1');
  });
});
