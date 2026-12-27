import type { BankColumnMap } from '../csv-detect';
import { parseAccountId, type Account } from '../../accounts/account';
import { HOME_BOOK_ID } from '../../books/book';
import { utcMillis } from '../../dates/instant';
import { parseCurrencyCode, type CurrencyCode } from '../../money/currency-code';
import { applyImportEdits, buildImportPlan, detectCsvFormat, parseCsvText } from '../index';

export function mustOk<T>(res: { ok: true; value: T } | { ok: false; error: unknown }): T {
  if (!res.ok) throw new Error(`Expected ok, got err: ${String(res.error)}`);
  return res.value;
}

export const code = (text: string): CurrencyCode => mustOk(parseCurrencyCode(text));

type MapAnswers = Partial<BankColumnMap>;

/** The plan for a file, with the mapping the app preselects. */
export function planFile(lines: readonly string[], currency: string, options: MapAnswers = {}) {
  const table = mustOk(parseCsvText(lines.join('\n')));
  const { format, bankMap } = detectCsvFormat(table);
  const account: Account = {
    id: mustOk(parseAccountId('acc')),
    name: 'Cash',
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
  return buildImportPlan({
    table,
    format,
    ...(format === 'bank' ? { bankMap: { ...bankMap, ...options } } : {}),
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
}

/** What importing a file would store. */
export function importFile(lines: readonly string[], currency: string, options: MapAnswers = {}) {
  const { entriesToSave, skippedRows } = applyImportEdits(planFile(lines, currency, options), {});
  return {
    stored: entriesToSave.map((e) => [e.title, e.amount, e.direction]),
    skipped: skippedRows,
  };
}

/** The Minor Units one bank amount is stored as, or the reason its row is skipped. */
export function readAmount(text: string, currency: string, decimalComma: boolean) {
  const { stored, skipped } = importFile(
    ['Date,Description,Amount', `2026-03-01,Row,"${text}"`],
    currency,
    { decimalComma },
  );
  return stored[0]?.[1] ?? skipped[0]?.replace(/^Row \d+: /, '') ?? 'nothing';
}
