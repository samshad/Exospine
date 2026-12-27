import { monthDay } from './dates/date-display';
import { type Entry, entryDescription } from './entries/entry';
import type { CurrencyInfo } from './money/currency-registry';
import { type FormattingSettings, resolveNumberMarks } from './money/formatting-settings';
import { formatCount, formatMoneyDisplay } from './money/money-display';
import { type Refusal, REFUSED_WRITE_TEXT, type RefusedItem } from './refused-write';

interface RefusedTextContext {
  readonly settings: FormattingSettings;
  readonly findCurrency: (code: Entry['currency']) => CurrencyInfo;
  readonly categoryName: (id: NonNullable<Entry['categoryId']>) => string | null;
}

function itemText(item: RefusedItem, context: RefusedTextContext): string {
  if (item.type === 'loan') return item.name;
  const { title, amount, currency, occurredOn, categoryId, transferGroup } = item;
  // A Transfer has no Category, so without a title it is named by what it is.
  const name =
    transferGroup !== null
      ? title || 'Transfer'
      : entryDescription(item, categoryId === null ? null : context.categoryName(categoryId));
  const money = formatMoneyDisplay(amount, context.findCurrency(currency), {
    settings: context.settings,
  });
  return `${name}, ${money}, ${monthDay(occurredOn)}`;
}

/**
 * What the person reads when a change that waited is refused later (ADR 0048): "Not saved:
 * Groceries, $45.00 CAD, Dec 24, and 29 more. Its account no longer exists. Please check it and
 * try again." Apart from `refused-write`, which every start loads, so that this loads with its view.
 */
export function refusedLaterText(refusal: Refusal, context: RefusedTextContext): string {
  const { code, item, others } = refusal;
  const more =
    others > 0 ? `, and ${formatCount(others, resolveNumberMarks(context.settings))} more` : '';
  return `Not saved: ${itemText(item, context)}${more}. ${REFUSED_WRITE_TEXT[code]} Please check it and try again.`;
}
