import type { AccountType } from '../accounts/account';
import { readLast4 } from '../accounts/account-validation';
import { HOME_ALIAS } from '../books/book-rules';
import type { CivilDate } from '../dates/civil-date';
import { parseEntryId, type EntryId } from '../entries/entry';
import type { CategoryKind, Direction, EntryKind, EntryStatus } from '../entries/entry-facts';
import type { CurrencyCode } from '../money/currency-code';
import { type CurrencyRegistry, ISO_REGISTRY } from '../money/currency-registry';
import type { MinorUnits } from '../money/money';
import { err, ok, type Result } from '../result';
import type { TaxRate } from '../tax/tax-rate';
import { readAttachmentsCell, type ReadAttachmentsCell } from './csv-attachments';
import { parseCsvDate, parseCsvTime } from './csv-date';
import type { BankColumnMap, CsvFormat } from './csv-detect';
import {
  createCellReader,
  normKey,
  parseImportAccountType,
  parseImportCategoryKind,
  parseImportColour,
  parseImportKind,
  parseImportStatus,
  parseScheduleFields,
  validateTextLimits,
  type CellReader,
  type ParsedScheduleFields,
} from './csv-parse-helpers';
import {
  extractDroppedLinks,
  parseBankAmountAndDirection,
  parseEquivalentFields,
  parseStandardAmountAndDirection,
  parseTaxFields,
  validateStrictCurrency,
} from './csv-parse-tax';
import type { ParsedCsvRow } from './csv-rfc4180';

export interface ParsedImportRow extends ReadAttachmentsCell {
  readonly rowNumber: number;
  readonly id: EntryId | null;
  readonly accountName: string;
  readonly accountLast4: string | null;
  readonly accountType: AccountType;
  /** Null waits for its Account: a row that names no currency has no Minor Units yet. */
  readonly amount: MinorUnits | null;
  readonly currency: CurrencyCode | null;
  readonly direction: Direction;
  readonly kind: EntryKind;
  readonly status: EntryStatus;
  readonly occurredOn: CivilDate;
  readonly timeOfDay: number | null;
  readonly title: string;
  readonly note: string;
  readonly categoryName: string;
  readonly subcategoryName: string;
  readonly categoryKind: CategoryKind | null;
  readonly categoryColour: number | null;
  readonly categoryIcon: string;
  readonly categoryEmoji: string;
  /** Null is a bank file, which names no Book: the row takes its Account's. */
  readonly bookName: string | null;
  readonly isPreV1BusinessKeyword: boolean;
  readonly taxLabel: string | null;
  readonly taxRate: TaxRate | null;
  readonly taxAmount: MinorUnits | null;
  readonly taxIsManual: boolean;
  readonly equivalentAmount: MinorUnits | null;
  readonly equivalentCurrency: CurrencyCode | null;
  readonly pairId: string | null;
  readonly droppedLinks: readonly string[];
  /** The row's `budget_id` (blank is null); kept or dropped when the plan is built. */
  readonly budgetId: string | null;
  readonly excludedBudgetIds: readonly string[];
  /** The row's `goal_id` (blank is null); kept or dropped when the plan is built. */
  readonly goalId: string | null;
  readonly schedule: ParsedScheduleFields;
}

export interface ParseCsvRowOptions {
  readonly headers: readonly string[];
  readonly format: CsvFormat;
  readonly bankMap?: BankColumnMap;
  readonly defaultCurrency?: CurrencyCode | null;
  readonly decimalComma?: boolean;
  readonly registry?: CurrencyRegistry;
}

function rowErr(rowNumber: number, message: string): Result<never, string> {
  return err(`Row ${String(rowNumber)}: ${message}`);
}

function getCell(
  reader: CellReader,
  format: CsvFormat,
  bankCol: string | null | undefined,
  ...aliases: string[]
): string {
  return format === 'bank' ? reader.getExact(bankCol ?? null) : reader.getAlias(...aliases);
}

/** Parses one CSV row into a validated, normalized ParsedImportRow or `"Row N: ..."` skip reason. */
export function parseCsvRow(
  row: ParsedCsvRow,
  options: ParseCsvRowOptions,
): Result<ParsedImportRow, string> {
  const { format, headers, bankMap } = options;
  const registry = options.registry ?? ISO_REGISTRY;
  const decimalComma = options.decimalComma ?? bankMap?.decimalComma ?? false;
  const reader = createCellReader(headers, row.cells);
  const cell = (bankCol: string | null | undefined, ...aliases: string[]) =>
    getCell(reader, format, bankCol, ...aliases);
  const rn = row.rowNumber;

  const rawId = cell(null, 'id');
  const idRes = rawId === '' ? ok<EntryId | null>(null) : parseEntryId(rawId);
  if (!idRes.ok) return rowErr(rn, `Unreadable id: ${rawId}`);
  const id = idRes.value;

  const pairId = cell(null, 'pair_id');
  const kindRes =
    format === 'bank'
      ? ok<EntryKind>('standard')
      : parseImportKind(reader.getAlias('kind'), format, pairId);
  if (!kindRes.ok) return rowErr(rn, kindRes.error);

  const rawDate = cell(bankMap?.dateColumn, 'date');
  const dateRes = parseCsvDate(rawDate, bankMap?.dateFormat ?? 'auto');
  if (!dateRes.ok) return rowErr(rn, dateRes.error);

  const timeRes = parseCsvTime(cell(null, 'time'));
  if (!timeRes.ok) return rowErr(rn, timeRes.error);
  const timeOfDay = timeRes.value ?? dateRes.value.timeOfDay;

  const rawCurrency = cell(bankMap?.currencyColumn, 'currency');
  const curRes = validateStrictCurrency(rawCurrency, registry);
  if (!curRes.ok) return rowErr(rn, curRes.error);

  const moneyOpts = {
    reader,
    colCurrency: curRes.value,
    defaultCurrency: options.defaultCurrency ?? null,
    registry,
  };
  const moneyRes =
    format === 'bank' && bankMap
      ? parseBankAmountAndDirection({ ...moneyOpts, bankMap })
      : parseStandardAmountAndDirection({ ...moneyOpts, decimalComma });
  if (!moneyRes.ok) return rowErr(rn, moneyRes.error);
  const { amount, direction, currency } = moneyRes.value;

  const accountName = cell(bankMap?.accountColumn, 'account');
  if (format !== 'bank' && accountName === '') return rowErr(rn, 'Missing account');

  const accountLast4 = readLast4(cell(null, 'account_last4'));
  const accountType = parseImportAccountType(cell(null, 'account_type'));

  const statusRes =
    format === 'bank'
      ? ok<EntryStatus>('posted')
      : parseImportStatus(
          reader.getAlias('status'),
          reader.getAlias('paid'),
          reader.getAlias('skipped'),
          format,
        );
  if (!statusRes.ok) return rowErr(rn, statusRes.error);

  const title = cell(bankMap?.titleColumn, 'title');
  const note = cell(bankMap?.noteColumn, 'note');
  const categoryName = cell(bankMap?.categoryColumn, 'category name', 'category_name');
  const subcategoryName = cell(bankMap?.subcategoryColumn, 'subcategory name', 'subcategory_name');

  const catKindRes = parseImportCategoryKind(cell(null, 'category_kind'));
  if (!catKindRes.ok) return rowErr(rn, catKindRes.error);

  const categoryIcon = cell(null, 'icon');
  const categoryEmoji = cell(null, 'emoji');
  const rawExcl = cell(null, 'excluded_budget_ids');
  const excludedIds =
    rawExcl === ''
      ? []
      : rawExcl
          .split(',')
          .map((s) => s.trim())
          .filter(Boolean);

  const textErr = validateTextLimits({
    title,
    note,
    icon: categoryIcon,
    emoji: categoryEmoji,
    excludedBudgetsCount: excludedIds.length,
  });
  if (textErr) return rowErr(rn, textErr);

  const rawBook = cell(null, 'book');
  const bookKey = normKey(rawBook);
  const isHomeKeyword = bookKey === '' || bookKey === 'home' || bookKey === HOME_ALIAS;
  const bookName = format === 'bank' ? null : isHomeKeyword ? 'Home' : rawBook;

  const taxRes = parseTaxFields({
    format,
    entryAmount: amount,
    currency,
    decimalComma,
    registry,
    reader,
  });
  if (!taxRes.ok) return rowErr(rn, taxRes.error);

  const eqRes = parseEquivalentFields({
    format,
    entryCurrency: currency,
    decimalComma,
    registry,
    reader,
  });
  if (!eqRes.ok) return rowErr(rn, eqRes.error);

  const schedRes = parseScheduleFields(reader, format);
  if (!schedRes.ok) return rowErr(rn, schedRes.error);

  const droppedLinks = extractDroppedLinks(reader, format);
  const rawBudgetId = format === 'bank' ? '' : reader.getAlias('budget_id');
  const rawGoalId = format === 'bank' ? '' : reader.getAlias('goal_id');

  return ok({
    rowNumber: rn,
    id,
    accountName,
    accountLast4,
    accountType,
    amount,
    currency,
    direction,
    kind: kindRes.value,
    status: statusRes.value,
    occurredOn: dateRes.value.date,
    timeOfDay,
    title,
    note,
    categoryName,
    subcategoryName,
    categoryKind: catKindRes.value,
    categoryColour: parseImportColour(cell(null, 'color')),
    categoryIcon,
    categoryEmoji,
    bookName,
    isPreV1BusinessKeyword: format === 'pre-v1' && bookKey === 'business',
    ...taxRes.value,
    ...eqRes.value,
    pairId: pairId === '' ? null : pairId,
    droppedLinks,
    budgetId: rawBudgetId === '' ? null : rawBudgetId,
    excludedBudgetIds: format === 'bank' ? [] : excludedIds,
    goalId: rawGoalId === '' ? null : rawGoalId,
    schedule: schedRes.value,
    ...readAttachmentsCell(format === 'bank' ? '' : reader.getAlias('attachments')),
  });
}
