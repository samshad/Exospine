// @vitest-environment node
import { describe, expect, it } from 'vitest';

import { compareAttachments } from '../../attachments/attachment';
import { utcMillis } from '../../dates/instant';
import {
  applyImportEdits,
  buildImportPlan,
  detectCsvFormat,
  parseCsvText,
  type BuildImportPlanInput,
  type ImportPlan,
} from '../index';
import { cellOf, driveId, item, items } from './csv-attachments-fixtures';
import { defaultCash, homeBook, mustOk, starterCats, usd } from './csv-import-plan-fixtures';

const HEADER = 'account,amount,currency,date,kind,direction,status,title,attachments';
const NOTE_ONE = '1 attachment in the file could not be read and was left out.';
const NOTE_TWO = '2 attachments in the file could not be read and were left out.';
const savings = { ...defaultCash, id: 'sav' as typeof defaultCash.id, name: 'Savings' };
const quoted = (cell: string): string => `"${cell.replaceAll('"', '""')}"`;
const rent = (cell: string): string =>
  `Cash,-900.00,USD,2026-01-15,standard,outflow,posted,Rent,${quoted(cell)}`;
const fuel = (cell: string): string =>
  `Cash,-60.00,USD,2026-01-20,standard,outflow,posted,Fuel,${quoted(cell)}`;

function planOf(
  lines: readonly string[],
  changed: Partial<BuildImportPlanInput> = {},
  header = HEADER,
): ImportPlan {
  const table = mustOk(parseCsvText([header, ...lines].join('\n')));
  const { format, bankMap } = detectCsvFormat(table);
  // Ids that fall as they are made: the order of the files must not lean on them.
  let seq = 1000;
  return buildImportPlan({
    table,
    format,
    ...(format === 'bank' ? { bankMap } : {}),
    existingBooks: [homeBook],
    existingAccounts: [defaultCash, savings],
    existingCategories: starterCats,
    existingEntryIds: new Set(),
    existingBudgets: [],
    existingGoals: [],
    mainCurrency: usd,
    now: utcMillis(5000),
    generateId: () => `gen-${String(--seq)}`,
    ...changed,
  });
}

/** The file names each planned Entry gets, in the order the app lists them. */
const filesByTitle = (plan: ImportPlan) =>
  plan.entriesToSave.map((entry) => [
    entry.title,
    plan.attachmentsToSave
      .filter((a) => a.entryId === entry.id)
      .sort(compareAttachments)
      .map((a) => a.fileName),
  ]);

describe('the import plan and Attachments', () => {
  it('gives the Entry each file of its cell, in the order of the file', () => {
    const plan = planOf([rent(cellOf(item(3), item(1), item(2)))]);
    const [entry] = plan.entriesToSave;

    expect(filesByTitle(plan)).toEqual([
      ['Rent', ['Receipt 3.pdf', 'Receipt 1.pdf', 'Receipt 2.pdf']],
    ]);
    expect(plan.attachmentsToSave.find((a) => a.driveFileId === driveId(1))).toMatchObject({
      entryId: entry?.id,
      fileName: 'Receipt 1.pdf',
      mediaType: 'application/pdf',
      size: 1001,
    });
    expect(new Set(plan.attachmentsToSave.map((a) => a.id)).size).toBe(3);
  });

  it.each<[string, string, number]>([
    ['a good file', cellOf(item(1)), 1],
    ['nothing', '', 0],
    ['broken JSON', '[{', 0],
    ['only bad items', cellOf(null, item(1, { size: -1 })), 0],
    ['51 files', cellOf(...items(51)), 50],
  ])('brings the Entry in when its cell holds %s', (_what, cell, files) => {
    const plan = planOf([rent(cell)]);

    expect(plan.counts).toMatchObject({ entriesToSave: 1, rowsSkipped: 0 });
    expect(plan.entriesToSave).toMatchObject([
      { amount: 90000, accountId: defaultCash.id, occurredOn: '2026-01-15', direction: 'outflow' },
    ]);
    expect(plan.attachmentsToSave).toHaveLength(files);
  });

  it('gives no note when every file can be read', () => {
    const plan = planOf([rent(cellOf(item(1)))]);

    expect(plan.notes.join('\n')).not.toContain('could not be read');
  });

  it('counts one file left out, as the last note', () => {
    const header = `${HEADER},loan_id`;
    const plan = planOf([`${rent(cellOf(item(1), null))},l-1`], {}, header);

    expect(plan.notes.length).toBeGreaterThan(1);
    expect(plan.notes.at(-1)).toBe(NOTE_ONE);
  });

  it('counts the files left out of several rows in one note', () => {
    const plan = planOf([rent(cellOf(item(1), null)), fuel('Receipt.pdf')]);

    expect(plan.notes.at(-1)).toBe(NOTE_TWO);
    expect(plan.notes.filter((n) => n.includes('could not be read'))).toHaveLength(1);
    expect(filesByTitle(plan)).toEqual([
      ['Rent', ['Receipt 1.pdf']],
      ['Fuel', []],
    ]);
  });

  it('does not count a row that cannot come in', () => {
    const loan = `Cash,-5.00,USD,2026-01-04,loan principal,outflow,posted,Loan,${quoted('bad')}`;
    const plan = planOf([loan, rent(cellOf(item(1), null))]);

    expect(plan.counts).toMatchObject({ entriesToSave: 1, rowsSkipped: 1 });
    expect(plan.notes.at(-1)).toBe(NOTE_ONE);
    expect(plan.attachmentsToSave).toHaveLength(1);
  });

  it('takes nothing from a row whose Entry is already there', () => {
    const lines = [`old-1,${rent(cellOf(item(1), null))}`];
    const header = `id,${HEADER}`;
    const plan = planOf(lines, { existingEntryIds: new Set(['old-1']) }, header);

    expect(plan.counts).toMatchObject({ alreadyPresent: 1, entriesToSave: 0 });
    expect(plan.attachmentsToSave).toEqual([]);
    expect(plan.notes.join('\n')).not.toContain('could not be read');
    expect(planOf(lines, {}, header).attachmentsToSave).toHaveLength(1);
  });

  it('takes nothing from a duplicate that is skipped, and takes it when saved', () => {
    const asked = planOf([rent(cellOf(item(1), null))], {
      existingEntryFacts: [
        {
          accountId: defaultCash.id,
          occurredOn: '2026-01-15',
          direction: 'outflow',
          amount: 90000,
          title: 'Rent',
          kind: 'standard',
          categoryId: null,
          subcategoryId: null,
        } as NonNullable<BuildImportPlanInput['existingEntryFacts']>[number],
      ],
    });
    const [found] = asked.possibleDuplicates;
    if (found === undefined) throw new Error('no possible duplicate');
    const choose = (choice: 'skip' | 'save') =>
      applyImportEdits(asked, { duplicateChoices: { [found.key]: choice } });

    const skipped = choose('skip');
    expect(skipped.counts.entriesToSave).toBe(0);
    expect(skipped.attachmentsToSave).toEqual([]);
    expect(skipped.notes.join('\n')).not.toContain('could not be read');

    const saved = choose('save');
    expect(filesByTitle(saved)).toEqual([['Rent', ['Receipt 1.pdf']]]);
    expect(saved.notes.at(-1)).toBe(NOTE_ONE);
  });

  it('does not read the column in a bank file', () => {
    const header = 'Date,Description,Amount,attachments';
    const line = `2026-01-15,Rent,-900.00,${quoted(cellOf(item(1), null))}`;
    const plan = planOf([line], {}, header);

    expect(plan.format).toBe('bank');
    expect(plan.counts.entriesToSave).toBe(1);
    expect(plan.attachmentsToSave).toEqual([]);
    expect(plan.notes.join('\n')).not.toContain('could not be read');
    expect(planOf([rent(cellOf(item(1), null))]).attachmentsToSave).toHaveLength(1);
  });

  it('gives each half of a Transfer its own files', () => {
    const half = (account: string, amount: string, way: string, cell: string) =>
      `${account},${amount},USD,2026-01-02,transfer,${way},posted,${account},${quoted(cell)},tg-1`;
    const plan = planOf(
      [
        half('Cash', '-100.00', 'outflow', cellOf(item(1), item(2), null)),
        half('Savings', '100.00', 'inflow', cellOf(item(1), item(3), null)),
      ],
      {},
      `${HEADER},pair_id`,
    );

    expect(filesByTitle(plan)).toEqual([
      ['Cash', ['Receipt 1.pdf', 'Receipt 2.pdf']],
      ['Savings', ['Receipt 1.pdf', 'Receipt 3.pdf']],
    ]);
    expect(plan.entriesToSave.map((e) => e.amount)).toEqual([10000, 10000]);
    expect(plan.notes.at(-1)).toBe(NOTE_TWO);
  });
});
