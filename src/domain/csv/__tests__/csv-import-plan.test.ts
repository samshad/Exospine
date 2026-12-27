import { describe, expect, it } from 'vitest';
import { utcMillis } from '../../dates/instant';
import { buildImportPlan, detectCsvFormat, parseCsvText } from '../index';
import {
  homeBook,
  atRow,
  mustOk,
  usd,
  defaultCash,
  closedCard,
  archivedBook,
  starterCats,
  archivedCat,
} from './csv-import-plan-fixtures';

describe('buildImportPlan', () => {
  function repeatedIdPlan() {
    const csv = [
      'id,account,account_last4,amount,currency,date,kind,direction,status,category name,book,loan_id,attachments',
      'existing-1,Cash,,-10.00,USD,2026-01-01,standard,outflow,posted,Groceries,Home,,',
      'dup-1,Old Visa,9999,-25.00,USD,2026-01-02,standard,outflow,posted,Legacy,old biz,l-1,att.pdf',
      'dup-1,Cash,,-15.00,USD,2026-01-03,standard,outflow,posted,Groceries,Home,,',
      'loan-1,Cash,,-50.00,USD,2026-01-04,loan principal,outflow,posted,,,,',
    ].join('\n');
    const table = mustOk(parseCsvText(csv));
    let seq = 0;
    const plan = buildImportPlan({
      table,
      format: 'v1',
      existingBooks: [homeBook, archivedBook],
      existingAccounts: [defaultCash, closedCard],
      existingCategories: [...starterCats, archivedCat],
      existingEntryIds: new Set(['existing-1']),
      existingBudgets: [],
      existingGoals: [],
      mainCurrency: usd,
      now: utcMillis(5000),
      generateId: () => `gen-${String(++seq)}`,
    });
    return { plan };
  }

  it('skips a row whose ID is already saved', () => {
    const { plan } = repeatedIdPlan();

    expect(plan.counts.alreadyPresent).toBe(1);
    expect(plan.counts.entriesToSave).toBe(2);
  });

  it('counts the rows that go into a Closed Account or an archived Category or Book', () => {
    const { plan } = repeatedIdPlan();

    expect(plan.counts.intoClosedAccounts).toBe(1);
    expect(plan.counts.archivedCategories).toBe(1);
    expect(plan.counts.archivedBooks).toBe(1);
  });

  it('skips a loan row and names it', () => {
    const { plan } = repeatedIdPlan();

    expect(plan.counts.rowsSkipped).toBe(1);
    expect(plan.skippedRows[0]).toBe('Row 5: Loan entries are not supported yet');
  });

  it('gives a new ID to the second row that repeats one', () => {
    const { plan } = repeatedIdPlan();

    expect(atRow(plan.entriesToSave, 0).id).toBe('dup-1');
    expect(atRow(plan.entriesToSave, 1).id).not.toBe('dup-1');
    expect(plan.notes.some((n) => n.includes('Duplicate ID'))).toBe(true);
    expect(atRow(plan.entriesToSave, 0).amount).toBe(2500);
    expect(atRow(plan.entriesToSave, 1).amount).toBe(1500);
  });

  it('notes attachments and the links it drops', () => {
    const { plan } = repeatedIdPlan();

    expect(
      plan.notes.some((n) => n.includes('Attachments will be supported in a later update')),
    ).toBe(true);
    expect(plan.notes.some((n) => n.includes('loan_id'))).toBe(true);
  });

  const travelPlan = (lines: readonly string[]) => {
    const table = mustOk(parseCsvText(lines.join('\n')));
    const { format, bankMap } = detectCsvFormat(table);
    let seq = 0;
    return buildImportPlan({
      table,
      format,
      ...(format === 'bank' ? { bankMap } : {}),
      existingBooks: [],
      existingAccounts: [],
      existingCategories: [],
      existingEntryIds: new Set(),
      existingBudgets: [],
      existingGoals: [],
      mainCurrency: usd,
      now: utcMillis(6000),
      generateId: () => `gen-${String(++seq)}`,
    });
  };

  it('guesses a new Category Kind by counting rows, not adding amounts across currencies', () => {
    const plan = travelPlan([
      'account,amount,currency,date,kind,category name',
      'Yen,-30000,JPY,2026-03-01,standard,Travel',
      'Dollars,20.00,USD,2026-03-02,standard,Travel',
      'Dollars,15.00,USD,2026-03-03,standard,Travel',
    ]);

    expect(plan.entriesToSave).toHaveLength(3);
    expect(plan.newCategories.find((c) => c.name === 'Travel')?.kind).toBe('income');
    expect(plan.entriesToSave.map((e) => e.amount)).toEqual([30000, 2000, 1500]);
  });

  it('guesses a new Category Kind without the rows that are not saved', () => {
    // No account column: one JPY Account takes every row, so the USD ones are skipped.
    const plan = travelPlan([
      'Date,Description,Amount,Currency,Category',
      '2026-03-01,Hotel,-30000,JPY,Travel',
      '2026-03-02,Refund,20.00,USD,Travel',
      '2026-03-03,Refund,15.00,USD,Travel',
    ]);

    expect(plan.counts).toMatchObject({ entriesToSave: 1, rowsSkipped: 2 });
    expect(plan.newCategories.find((c) => c.name === 'Travel')?.kind).toBe('expense');
    expect(atRow(plan.entriesToSave, 0).amount).toBe(30000);
  });

  it('creates each new Book once, as a Business Book after every existing Book', () => {
    const csv = [
      'id,account,amount,currency,date,kind,book',
      ',Cash,-10.00,USD,2026-01-01,standard,Studio',
      ',Cash,-5.00,USD,2026-01-02,standard,Studio',
      ',Cash,-5.00,USD,2026-01-03,standard,Shop',
    ].join('\n');
    const table = mustOk(parseCsvText(csv));
    const { format, bankMap } = detectCsvFormat(table);
    let seq = 0;
    const plan = buildImportPlan({
      table,
      format,
      bankMap,
      existingBooks: [homeBook, archivedBook],
      existingAccounts: [],
      existingCategories: [],
      existingEntryIds: new Set(),
      existingBudgets: [],
      existingGoals: [],
      mainCurrency: usd,
      now: utcMillis(6000),
      generateId: () => `gen-${String(++seq)}`,
    });

    expect(plan.newBooks.map((b) => [b.name, b.kind, b.sortOrder])).toEqual([
      ['Studio', 'business', 2],
      ['Shop', 'business', 3],
    ]);
    expect(plan.entriesToSave.map((e) => e.amount)).toEqual([1000, 500, 500]);
  });
});
