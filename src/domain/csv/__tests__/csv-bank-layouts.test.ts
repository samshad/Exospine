import { describe, expect, it } from 'vitest';
import { parseAccountId, type Account } from '../../accounts/account';
import { HOME_BOOK_ID } from '../../books/book';
import { utcMillis } from '../../dates/instant';
import { parseCurrencyCode, type CurrencyCode } from '../../money/currency-code';
import { applyImportEdits, buildImportPlan, detectCsvFormat, parseCsvText } from '../index';
import { type BankLayout, LAYOUTS } from './csv-bank-layout-files';

function mustOk<T>(res: { ok: true; value: T } | { ok: false; error: unknown }): T {
  if (!res.ok) throw new Error(`Expected ok, got err: ${String(res.error)}`);
  return res.value;
}

const code = (text: string): CurrencyCode => mustOk(parseCurrencyCode(text));

/** Imports a file into one Account of its currency, with the mapping the app preselects. */
function importLayout({ lines, currency, picks }: BankLayout) {
  const table = mustOk(parseCsvText(lines.join('\n')));
  const { format, bankMap } = detectCsvFormat(table);
  const account: Account = {
    id: mustOk(parseAccountId('acc')),
    name: 'Current',
    type: 'cash',
    last4: null,
    currency: code(currency),
    defaultBookId: HOME_BOOK_ID,
    colour: null,
    sortOrder: 0,
    isDefault: true,
    isClosed: false,
  };
  let seq = 0;
  const plan = buildImportPlan({
    table,
    format,
    bankMap: { ...bankMap, ...picks },
    existingBooks: [],
    existingAccounts: [account],
    existingCategories: [],
    existingEntryIds: new Set(),
    existingBudgets: [],
    existingGoals: [],
    mainCurrency: code('USD'),
    now: utcMillis(1000),
    generateId: () => `gen-${String(++seq)}`,
  });
  return applyImportEdits(plan, {});
}

describe('bank files from different countries', () => {
  it.each(LAYOUTS)('reads $bank ($source)', (layout) => {
    const { entriesToSave, skippedRows } = importLayout(layout);
    expect(skippedRows).toEqual([]);
    expect(entriesToSave.map((e) => [e.occurredOn, e.amount, e.direction])).toEqual(layout.entries);
  });
});
