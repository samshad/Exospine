import { describe, expect, it } from 'vitest';

import type { Account } from '../../accounts/account';
import { utcMillis } from '../../dates/instant';
import type { Entry } from '../../entries/entry';
import {
  applyImportEdits,
  buildImportPlan,
  detectCsvFormat,
  duplicateKey,
  type ImportPlan,
  missingDuplicateChoices,
  parseCsvText,
  type SavedEntryFact,
} from '../index';
import { defaultCash, homeBook, mustOk, starterCats, usd } from './csv-import-plan-fixtures';

const HEADER = 'account,amount,currency,date,kind,direction,status,title';
const rent = 'Cash,-900.00,USD,2026-01-15,standard,outflow,posted,Rent';
const fuel = 'Cash,-60.00,USD,2026-01-20,standard,outflow,posted,Fuel';

const savings: Account = { ...defaultCash, id: 'sav' as Account['id'], name: 'Savings' };

function planOf(
  lines: readonly string[],
  saved: readonly SavedEntryFact[] = [],
  accounts: readonly Account[] = [defaultCash, savings],
  header = HEADER,
  categories = starterCats,
): ImportPlan {
  const table = mustOk(parseCsvText([header, ...lines].join('\n')));
  let seq = 0;
  return buildImportPlan({
    table,
    format: detectCsvFormat(table).format,
    existingBooks: [homeBook],
    existingAccounts: accounts,
    existingCategories: categories,
    existingEntryIds: new Set(),
    existingEntryFacts: saved,
    existingBudgets: [],
    existingGoals: [],
    mainCurrency: usd,
    now: utcMillis(5000),
    generateId: () => `gen-${String(++seq)}`,
  });
}

/** What the device holds once these Entries are saved. */
const factsOf = (entries: readonly Entry[]): SavedEntryFact[] =>
  entries.flatMap((e) =>
    e.accountId === null
      ? []
      : [
          {
            accountId: e.accountId,
            occurredOn: e.occurredOn,
            direction: e.direction,
            amount: e.amount,
            title: e.title,
            kind: e.kind,
            categoryId: e.categoryId,
            subcategoryId: e.subcategoryId,
          },
        ],
  );

const savedOf = (...lines: string[]) => factsOf(planOf(lines).entriesToSave);
const askedRows = (plan: ImportPlan) => plan.possibleDuplicates.map((d) => d.rowNumber);
const chooseAll = (plan: ImportPlan, choice: 'skip' | 'save') =>
  applyImportEdits(plan, {
    duplicateChoices: Object.fromEntries(plan.possibleDuplicates.map((d) => [d.key, choice])),
  });

describe('possible duplicates of a CSV import (#748)', () => {
  it('asks about no equal rows of one file on an empty Account', () => {
    const plan = planOf([rent, rent]);
    expect(plan.possibleDuplicates).toEqual([]);
    expect(plan.counts.entriesToSave).toBe(2);
  });

  it('asks about every row of the same file a second time, with nothing chosen', () => {
    const plan = planOf([rent, fuel], savedOf(rent, fuel));
    expect(askedRows(plan)).toEqual([2, 3]);
    expect(missingDuplicateChoices(plan.possibleDuplicates)).toBe(2);
    expect(plan.counts.entriesToSave).toBe(2);
    expect(plan.counts.duplicatesSkipped).toBe(0);
    expect(plan.possibleDuplicates[0]).toEqual({
      key: duplicateKey(2, defaultCash.id),
      rowNumber: 2,
      date: '2026-01-15',
      title: 'Rent',
      kind: 'standard',
      categoryName: null,
      amount: 90000,
      currency: 'USD',
      direction: 'outflow',
      accountName: 'Cash',
      saved: { title: 'Rent', kind: 'standard', categoryName: 'Other Expense' },
      choice: null,
    });
  });

  it('lets one saved Entry answer for one row, the first of the file', () => {
    expect(askedRows(planOf([rent, rent], savedOf(rent)))).toEqual([2]);
  });

  it('asks only about the overlap of two months', () => {
    const february = 'Cash,-900.00,USD,2026-02-15,standard,outflow,posted,Rent';
    expect(askedRows(planOf([rent, fuel, february], savedOf(rent, fuel)))).toEqual([2, 3]);
  });

  it.each([
    ['Account', rent.replace('Cash', 'Savings')],
    ['direction', rent.replace('-900.00', '900.00').replace('outflow', 'inflow')],
    ['amount', rent.replace('900.00', '900.01')],
    ['date', rent.replace('01-15', '01-16')],
  ])('asks nothing about a row with another %s', (_what, line) => {
    expect(planOf([line], savedOf(rent)).possibleDuplicates).toEqual([]);
  });

  it('does not compare the title, and names the saved one', () => {
    const [fact] = savedOf(rent);
    if (fact === undefined) throw new Error('no fact');
    const plan = planOf([rent], [{ ...fact, title: 'January rent' }]);
    expect(plan.possibleDuplicates[0]?.saved.title).toBe('January rent');
  });

  it('names the saved Category by its path, and nothing for one that is gone', () => {
    const [main] = starterCats;
    const [fact] = savedOf(rent);
    if (main === undefined || fact === undefined) throw new Error('no fixture');
    const sub = { ...main, id: 'sub-1' as typeof main.id, parentId: main.id, name: 'Coffee' };
    const savedName = (categoryId: typeof main.id, subcategoryId: typeof main.id | null) =>
      planOf([rent], [{ ...fact, categoryId, subcategoryId }], [defaultCash], HEADER, [main, sub])
        .possibleDuplicates[0]?.saved.categoryName;

    expect(savedName(main.id, null)).toBe(main.name);
    expect(savedName(main.id, sub.id)).toBe(`${main.name} › Coffee`);
    expect(savedName('gone' as typeof main.id, null)).toBeNull();
  });

  it('asks nothing about a row with an id', () => {
    const plan = planOf([`x1,${rent}`], savedOf(rent), [defaultCash], `id,${HEADER}`);
    expect(plan.possibleDuplicates).toEqual([]);
    expect(plan.counts.entriesToSave).toBe(1);
  });

  it('asks nothing about a row of a new Account', () => {
    expect(planOf([rent], savedOf(rent), []).possibleDuplicates).toEqual([]);
  });

  it('asks again for another Account and keeps the earlier choice for the earlier one', () => {
    const saved = [...savedOf(rent), ...savedOf(rent.replace('Cash', 'Savings'))];
    const first = chooseAll(planOf([rent], saved), 'skip');
    const [key] = first._base.accountDrafts.map((d) => d.key);
    if (key === undefined) throw new Error('no draft');

    const other = applyImportEdits(first, { accountMappings: { [key]: savings.id } });
    expect(other.possibleDuplicates).toMatchObject([{ accountName: 'Savings', choice: null }]);
    expect(other.counts.entriesToSave).toBe(1);

    const back = applyImportEdits(other, { accountMappings: { [key]: defaultCash.id } });
    expect(back.possibleDuplicates).toMatchObject([{ accountName: 'Cash', choice: 'skip' }]);
    expect(back.counts.entriesToSave).toBe(0);
  });

  it('leaves a skipped row out of everything, with no new Category or Account', () => {
    const line = 'Cash,-5.00,USD,2026-01-15,standard,outflow,posted,Tea';
    const header = `${HEADER},category name`;
    const rows = [`${line},Brand new`, `${line.replace('Cash', 'Visa')},`];
    const plan = planOf(rows, savedOf(line), [defaultCash], header);
    const skipped = chooseAll(plan, 'skip');
    expect(plan.categoriesToCreate).toHaveLength(1);
    expect(skipped.categoriesToCreate).toEqual([]);
    expect(skipped.accountsToCreate.map((a) => a.name)).toEqual(['Visa']);

    const none = chooseAll(planOf([`${line},Brand new`], savedOf(line), [], header), 'skip');
    expect(none.possibleDuplicates).toEqual([]);
    const all = chooseAll(
      planOf([`${line},Brand new`], savedOf(line), [defaultCash], header),
      'skip',
    );
    expect(all.counts).toMatchObject({ entriesToSave: 0, duplicatesSkipped: 1, rowsSkipped: 0 });
    expect(all.categoriesToCreate).toEqual([]);
    expect(all.accountsToCreate).toEqual([]);
  });

  it('saves a row chosen "save"', () => {
    const plan = chooseAll(planOf([rent], savedOf(rent)), 'save');
    expect(plan.counts).toMatchObject({ entriesToSave: 1, duplicatesSkipped: 0 });
    expect(plan.possibleDuplicates).toMatchObject([{ choice: 'save' }]);
  });

  it('counts the other half of a skipped Transfer half as one-sided', () => {
    const header = `${HEADER},pair_id`;
    const out = 'Cash,-100.00,USD,2026-01-02,transfer,outflow,posted,Move,tg-1';
    const into = 'Savings,100.00,USD,2026-01-02,transfer,inflow,posted,Move,tg-1';
    const saved = factsOf(planOf([out], [], [defaultCash, savings], header).entriesToSave);
    const plan = planOf([out, into], saved, [defaultCash, savings], header);
    expect(plan.counts.oneSidedTransfers).toBe(0);
    const skipped = chooseAll(plan, 'skip');
    expect(skipped.counts).toMatchObject({ entriesToSave: 1, oneSidedTransfers: 1 });
  });
});
