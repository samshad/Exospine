/** The tax of a file after a choice on the import page: the row's kind still decides (#737, point 4). */
import { describe, expect, it } from 'vitest';

import { type Account, parseAccountId } from '../../accounts/account';
import { utcMillis } from '../../dates/instant';
import { NO_TAX_FIELDS } from '../../entries/entry';
import { parseCurrencyCode } from '../../money/currency-code';
import { applyImportEdits, buildImportPlan, detectCsvFormat, parseCsvText } from '../../index';
import { atRow, defaultCash, homeBook, mustOk } from './csv-import-plan-fixtures';

const yenCash: Account = {
  ...defaultCash,
  id: mustOk(parseAccountId('acc-jpy')),
  name: 'Yen',
  currency: mustOk(parseCurrencyCode('JPY')),
  isDefault: false,
};

function planFor(lines: readonly string[]) {
  const table = mustOk(parseCsvText(lines.join('\n')));
  let seq = 0;
  return buildImportPlan({
    table,
    format: detectCsvFormat(table).format,
    existingBooks: [homeBook],
    existingAccounts: [defaultCash, yenCash],
    existingCategories: [],
    existingEntryIds: new Set(),
    existingBudgets: [],
    existingGoals: [],
    mainCurrency: defaultCash.currency,
    now: utcMillis(1000),
    generateId: () => `gen-${String(++seq)}`,
  });
}

/** Every Account of the file goes into `account`. */
const into = (plan: ReturnType<typeof planFor>, account: Account) =>
  applyImportEdits(plan, {
    accountMappings: Object.fromEntries(plan.accountMappings.map((m) => [m.key, account.id])),
  });

const V1 = 'account,amount,currency,date,kind,direction,pair_id,tax_rate,tax_amount';

describe('after another Account is chosen', () => {
  it('a row that waited for its currency has tax only when it is Standard', () => {
    const plan = planFor([
      V1,
      'Cash,11300,,2026-12-01,transfer,outflow,tg,13,1300',
      'Other,11300,,2026-12-01,transfer,inflow,tg,13,1300',
      'Cash,11300,,2026-12-01,balance_correction,outflow,,13,1300',
      'Cash,11300,,2026-12-01,standard,outflow,,13,1300',
    ]);
    for (const [account, tax] of [
      [yenCash, 1300],
      [defaultCash, 130_000],
    ] as const) {
      const { entriesToSave } = into(plan, account);
      expect(entriesToSave.map((e) => e.amount)).toEqual(Array(4).fill((tax / 13) * 113));
      for (const entry of entriesToSave.slice(0, 3)) expect(entry).toMatchObject(NO_TAX_FIELDS);
      expect(atRow(entriesToSave, 3)).toMatchObject({ taxRate: 13_000, taxAmount: tax });
    }
  });

  it('a pre-v1 row that pairing made a Transfer has none, also when its pair is split', () => {
    const plan = planFor([
      'id,account,amount,currency,date,type,pair_id,hst_rate,hst_amount',
      't1,Cash,-11300,,2026-12-01,,t2,,',
      't2,Other,11300,,2026-12-01,,,13,1300',
      's1,Cash,-11300,,2026-12-01,,,13,',
    ]);
    const { entriesToSave } = into(plan, yenCash);
    const [first, second, standard] = entriesToSave;
    expect(entriesToSave.map((e) => e.kind)).toEqual(['transfer', 'transfer', 'standard']);
    expect(second?.transferGroup).not.toBe(first?.transferGroup);
    expect(second).toMatchObject({ amount: 11_300, ...NO_TAX_FIELDS });
    expect(standard).toMatchObject({ taxLabel: 'HST', taxRate: 13_000, taxAmount: 1300 });
  });
});
