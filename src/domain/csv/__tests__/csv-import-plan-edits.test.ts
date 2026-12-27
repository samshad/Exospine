import { describe, expect, it } from 'vitest';
import { type Account, parseAccountId } from '../../accounts/account';
import { utcMillis } from '../../dates/instant';
import {
  applyImportEdits,
  buildImportPlan,
  detectCsvFormat,
  parseCsvText,
  type BankColumnMap,
} from '../index';
import {
  homeBook,
  atRow,
  mustOk,
  usd,
  cad,
  eur,
  defaultCash,
  closedCard,
  starterCats,
} from './csv-import-plan-fixtures';

describe('buildImportPlan & applyImportEdits', () => {
  function bankPlan() {
    const csv = [
      'Date,Description,Amount,Category,Subcategory',
      '2026-02-01,Lunch,-12.00,,',
      '2026-02-02,Refund,5.00,,',
      '2026-02-03,Freelance,500.00,Consulting,Design',
      '2026-02-05,Retainer,100.00,Consulting,Design',
      '2026-02-04,Software,-50.00,Consulting,Tools',
    ].join('\n');
    const table = mustOk(parseCsvText(csv));
    const { format, bankMap } = detectCsvFormat(table);
    const updatedMap: BankColumnMap = {
      ...bankMap,
      subcategoryColumn: 'Subcategory',
    };
    let seq = 0;
    const plan = buildImportPlan({
      table,
      format,
      bankMap: updatedMap,
      existingBooks: [homeBook],
      existingAccounts: [defaultCash, closedCard],
      existingCategories: starterCats,
      existingEntryIds: new Set(),
      existingBudgets: [],
      existingGoals: [],
      mainCurrency: usd,
      now: utcMillis(6000),
      generateId: () => `gen-${String(++seq)}`,
    });
    return { table, format, updatedMap, plan };
  }

  it('groups rows with no account under one mapping', () => {
    const { plan } = bankPlan();

    expect(plan.accountMappings).toHaveLength(1);
    expect(atRow(plan.accountMappings, 0).label).toBe('Imported Account');
  });

  it('puts a blank category under Other Expense or Other Income', () => {
    const { plan } = bankPlan();

    expect(atRow(plan.entriesToSave, 0).categoryId).toBe('cat-other-expense');
    expect(atRow(plan.entriesToSave, 1).categoryId).toBe('cat-other-income');
    expect(plan.notes.some((n) => n.includes('Other Expense'))).toBe(true);
    expect(atRow(plan.entriesToSave, 0).amount).toBe(1200);
    expect(atRow(plan.entriesToSave, 1).amount).toBe(500);
  });

  it('guesses the Kind of a new Category, and its Subcategory follows', () => {
    const { plan } = bankPlan();

    const consulting = plan.newCategories.find((c) => c.name === 'Consulting');
    expect(consulting).toBeDefined();
    if (!consulting) throw new Error('Expected Consulting category');
    expect(consulting.kind).toBe('income'); // 2 inflow rows > 1 outflow row
    const designSub = plan.newCategories.find((c) => c.name === 'Design');
    expect(designSub?.kind).toBe('income');
  });

  it('carries a Kind flip to the Subcategories and remaps the account', () => {
    const { plan } = bankPlan();

    // Flip Consulting to 'expense' and remap account to closedCard
    const edited = applyImportEdits(plan, {
      accountMappings: { [atRow(plan.accountMappings, 0).key]: closedCard.id },
      categoryKinds: { consulting: 'expense' },
    });
    expect(edited.counts.intoClosedAccounts).toBe(5);
    expect(edited.newCategories.find((c) => c.name === 'Consulting')?.kind).toBe('expense');
    expect(edited.newCategories.find((c) => c.name === 'Design')?.kind).toBe('expense');
    expect(edited.newCategories.find((c) => c.name === 'Tools')?.kind).toBe('expense');
    expect(atRow(edited.entriesToSave, 0).amount).toBe(1200);
  });

  it('gives rows with no currency the one of the Account picked', () => {
    const { table, format, updatedMap, plan } = bankPlan();

    // Remap to a EUR account -> adopts EUR if currency was null
    const eurAcc: Account = {
      ...defaultCash,
      id: mustOk(parseAccountId('acc-eur')),
      name: 'Euro',
      currency: eur,
      isDefault: false,
    };
    let seq = 100;
    const editedEur = applyImportEdits(
      buildImportPlan({
        table,
        format,
        bankMap: updatedMap,
        existingBooks: [homeBook],
        existingAccounts: [defaultCash, eurAcc],
        existingCategories: starterCats,
        existingEntryIds: new Set(),
        existingBudgets: [],
        existingGoals: [],
        mainCurrency: usd,
        now: utcMillis(6000),
        generateId: () => `gen-${String(++seq)}`,
      }),
      { accountMappings: { [atRow(plan.accountMappings, 0).key]: eurAcc.id } },
    );
    expect(atRow(editedEur.entriesToSave, 0).currency).toBe(eur);
    expect(atRow(editedEur.entriesToSave, 0).amount).toBe(1200);
  });

  function dollarPlan() {
    const csv = [
      'Date,Description,Amount',
      '2026-02-01,Coffee,-$4.50',
      '2026-02-02,Payroll,$100.00',
    ].join('\n');
    const table = mustOk(parseCsvText(csv));
    const { format, bankMap } = detectCsvFormat(table);
    const eurDefault: Account = {
      ...defaultCash,
      id: mustOk(parseAccountId('acc-eur')),
      name: 'Euro',
      currency: eur,
    };
    const cadAcc: Account = {
      ...defaultCash,
      id: mustOk(parseAccountId('acc-cad')),
      name: 'Chequing CAD',
      currency: cad,
      isDefault: false,
    };
    const usdAcc: Account = {
      ...defaultCash,
      id: mustOk(parseAccountId('acc-usd')),
      name: 'Chequing USD',
      currency: usd,
      isDefault: false,
    };
    let seq = 0;
    const plan = buildImportPlan({
      table,
      format,
      bankMap,
      existingBooks: [homeBook],
      existingAccounts: [eurDefault, cadAcc, usdAcc],
      existingCategories: starterCats,
      existingEntryIds: new Set(),
      existingBudgets: [],
      existingGoals: [],
      mainCurrency: eur,
      now: utcMillis(7000),
      generateId: () => `gen-${String(++seq)}`,
    });

    // Initially matched to eurDefault (EUR), so bare $ rows are skipped until a dollar account is picked
    const key = atRow(plan.accountMappings, 0).key;
    const pickedCad = applyImportEdits(plan, { accountMappings: { [key]: cadAcc.id } });
    return { key, plan, cadAcc, usdAcc, eurDefault, pickedCad };
  }

  it('skips bare $ rows while the Account is in euros', () => {
    const { plan } = dollarPlan();

    expect(plan.accountMappings).toHaveLength(1);
    expect(plan.counts.entriesToSave).toBe(0);
    expect(plan.counts.rowsSkipped).toBe(2);
  });

  it('saves bare $ rows in the currency of the dollar Account picked', () => {
    const { pickedCad } = dollarPlan();

    expect(pickedCad.counts.entriesToSave).toBe(2);
    expect(pickedCad.counts.rowsSkipped).toBe(0);
    expect(atRow(pickedCad.entriesToSave, 0).currency).toBe(cad);
    expect(atRow(pickedCad.entriesToSave, 0).amount).toBe(450);
    expect(atRow(pickedCad.entriesToSave, 0).direction).toBe('outflow');
    expect(atRow(pickedCad.entriesToSave, 1).currency).toBe(cad);
    expect(atRow(pickedCad.entriesToSave, 1).amount).toBe(10000);
    expect(atRow(pickedCad.entriesToSave, 1).direction).toBe('inflow');
  });

  it('follows the Account when it is changed again', () => {
    const { key, usdAcc, eurDefault, pickedCad } = dollarPlan();

    // Switching target Account currency in applyImportEdits from CAD to USD and back to EUR
    const switchedUsd = applyImportEdits(pickedCad, { accountMappings: { [key]: usdAcc.id } });
    expect(switchedUsd.counts.entriesToSave).toBe(2);
    expect(atRow(switchedUsd.entriesToSave, 0).currency).toBe(usd);

    const switchedEur = applyImportEdits(switchedUsd, {
      accountMappings: { [key]: eurDefault.id },
    });
    expect(switchedEur.counts.entriesToSave).toBe(0);
    expect(switchedEur.counts.rowsSkipped).toBe(2);
    expect(atRow(switchedUsd.entriesToSave, 0).amount).toBe(450);
  });
});
