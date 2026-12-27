/** An import stores tax on a Standard Entry only (#737, point 4). */
import { describe, expect, it } from 'vitest';

import { utcMillis } from '../../dates/instant';
import { NO_TAX_FIELDS } from '../../entries/entry';
import { buildImportPlan, detectCsvFormat, parseCsvText } from '../../index';
import { defaultCash, homeBook, mustOk, usd } from './csv-import-plan-fixtures';

function planFor(lines: readonly string[]) {
  const table = mustOk(parseCsvText(lines.join('\n')));
  const { format, bankMap } = detectCsvFormat(table);
  let seq = 0;
  return buildImportPlan({
    table,
    format,
    ...(format === 'bank' ? { bankMap } : {}),
    existingBooks: [homeBook],
    existingAccounts: [defaultCash],
    existingCategories: [],
    existingEntryIds: new Set(),
    existingBudgets: [],
    existingGoals: [],
    mainCurrency: usd,
    now: utcMillis(1000),
    generateId: () => `gen-${String(++seq)}`,
  });
}

interface File {
  readonly head: string;
  readonly taxHead: string;
  /** Each row as it is without tax, and its tax cells. */
  readonly rows: readonly (readonly [string, string])[];
}

const taxed = (f: File) =>
  planFor([`${f.head},${f.taxHead}`, ...f.rows.map(([row, tax]) => `${row},${tax}`)]);
const plain = (f: File) => planFor([f.head, ...f.rows.map(([row]) => row)]);

const V1 = {
  head: 'date,time,amount,currency,direction,kind,account,title,note,pair_id',
  taxHead: 'tax_label,tax_rate,tax_amount,tax_manual',
};
// The empty `cad_value` column keeps the file read as pre-v1 when its tax columns are away.
const PRE_V1 = {
  head: 'id,account,amount,currency,date,type,pair_id,title,cad_value',
  taxHead: 'hst_rate,hst_amount,hst_manual',
};

const WITHOUT_TAX: readonly (readonly [string, File])[] = [
  [
    'a Transfer pair',
    {
      ...V1,
      rows: [
        ['2026-12-01,09:30,113.00,USD,outflow,transfer,Cash,Move,Why,tg', 'HST,13,13.00,'],
        ['2026-12-01,09:30,113.00,USD,inflow,transfer,Savings,Move,Why,tg', 'HST,13,12.00,true'],
      ],
    },
  ],
  [
    'a one-sided Transfer',
    { ...V1, rows: [['2026-12-01,,113.00,USD,outflow,transfer,Cash,Move,,', ',,13.00,true']] },
  ],
  [
    'a row that pairing turns into a Transfer',
    {
      ...PRE_V1,
      rows: [
        ['t1,Cash,-113.00,USD,2026-12-01,,t2,Out,', ',,'],
        ['t2,Savings,113.00,USD,2026-12-01,,,In,', '13,13.00,'],
      ],
    },
  ],
  [
    'a Balance Correction',
    {
      ...V1,
      rows: [
        ['2026-12-01,,113.00,USD,outflow,balance_correction,Cash,Count,,', 'HST,13,13.00,true'],
      ],
    },
  ],
];

describe('a row of a kind without tax', () => {
  it.each(WITHOUT_TAX)('keeps everything of %s but its tax', (_name, file) => {
    const { entriesToSave } = taxed(file);
    expect(entriesToSave).toHaveLength(file.rows.length);
    expect(entriesToSave.map((e) => e.kind)).not.toContain('standard');
    for (const entry of entriesToSave) expect(entry).toMatchObject(NO_TAX_FIELDS);
    expect(entriesToSave).toEqual(plain(file).entriesToSave);
  });
});

const tax = (file: File) =>
  taxed(file).entriesToSave.map((e) => [
    e.kind,
    e.direction,
    e.taxLabel,
    e.taxRate,
    e.taxAmount,
    e.taxIsManual,
  ]);

describe('a Standard Entry', () => {
  it('keeps its tax to the cent: Expense, Income and refund', () => {
    const head = `${V1.head},category name,category_kind`;
    const rows = [
      ['2026-12-01,,113.00,USD,outflow,standard,Cash,,,,Food,expense', 'HST,13,13.00,'],
      ['2026-12-02,,113.00,USD,inflow,standard,Cash,,,,Pay,income', 'HST,13,12.99,true'],
      ['2026-12-03,,113.00,USD,inflow,standard,Cash,,,,Food,expense', ',,7.01,true'],
      ['2026-12-04,,113.00,USD,outflow,standard,Cash,,,,Food,expense', 'Zero,0,0.00,'],
    ] as const;
    expect(tax({ ...V1, head, rows })).toEqual([
      ['standard', 'outflow', 'HST', 13_000, 1300, false],
      ['standard', 'inflow', 'HST', 13_000, 1299, true],
      ['standard', 'inflow', null, null, 701, true],
      ['standard', 'outflow', 'Zero', 0, 0, false],
    ]);
  });

  it('gets the amount of a rate that a pre-v1 file gives alone', () => {
    const file = { ...PRE_V1, rows: [['s1,Cash,-113.00,USD,2026-12-01,,,Buy,', '13,,']] } as const;
    expect(tax(file)).toEqual([['standard', 'outflow', 'HST', 13_000, 1300, false]]);
  });
});
