/** The lines that say what a period was filed with, and how today's figures differ. */
import {
  type CurrencyCode,
  type FiledFigure,
  type FiledFigures,
  filedNetTax,
  type MinorUnits,
  type TotalAmount,
} from '@/domain';
import {
  EXPENSES_PRE_TAX_TEXT,
  NET_TAX_TEXT,
  TAX_COLLECTED_TEXT,
  TAX_PAID_TEXT,
} from '@/shared/lib/common-texts';

import {
  INCOME_PRE_TAX_TEXT,
  keepTodayText,
  keptWithFilingText,
  filedAmountText,
} from './filing-texts';

export interface FiledMoney {
  readonly format: (currency: CurrencyCode, amount: TotalAmount) => string;
  /** The currency a filing with nothing in it reads in; null before one is chosen. */
  readonly main: CurrencyCode | null;
}

/** Net tax first: it is always shown, the others only when they differ. */
const LINES: readonly { label: string; value: (figure: FiledFigure) => TotalAmount }[] = [
  { label: NET_TAX_TEXT, value: filedNetTax },
  { label: TAX_COLLECTED_TEXT, value: (figure) => figure.collected },
  { label: TAX_PAID_TEXT, value: (figure) => figure.paid },
  { label: INCOME_PRE_TAX_TEXT, value: (figure) => figure.income },
  { label: EXPENSES_PRE_TAX_TEXT, value: (figure) => figure.expenses },
];

/** A currency that one side does not hold reads as zero there. */
function figureIn(figures: FiledFigures, currency: CurrencyCode): FiledFigure {
  const zero = 0 as MinorUnits;
  return (
    figures.find((figure) => figure.currency === currency) ?? {
      currency,
      collected: zero,
      paid: zero,
      income: zero,
      expenses: zero,
    }
  );
}

/** The currencies of the lists, in their order; with none at all, the Main Currency. */
function currenciesOf(figures: FiledFigures, { main }: FiledMoney): CurrencyCode[] {
  const found = [...new Set(figures.map((figure) => figure.currency))];
  return found.length === 0 && main !== null ? [main] : found;
}

/** `now` is null when today's figures cannot be compared: Filters on, too large, another period. */
export function filedLines(
  kept: FiledFigures,
  now: FiledFigures | null,
  money: FiledMoney,
): string[] {
  return currenciesOf([...kept, ...(now ?? [])], money).flatMap((currency) => {
    const before = figureIn(kept, currency);
    const after = now === null ? null : figureIn(now, currency);
    return LINES.flatMap(({ label, value }, index) => {
      const was = value(before);
      const is = after === null ? was : value(after);
      if (is === was && index > 0) return [];
      const changed = is === was ? null : money.format(currency, is);
      return [filedAmountText(label, money.format(currency, was), changed)];
    });
  });
}

const netTexts = (figures: FiledFigures, money: FiledMoney): string[] =>
  currenciesOf(figures, money).map((currency) =>
    money.format(currency, filedNetTax(figureIn(figures, currency))),
  );

/** What "Mark as Filed" is going to keep, a line per currency. */
export const keptLines = (figures: FiledFigures, money: FiledMoney): string[] =>
  netTexts(figures, money).map(keptWithFilingText);

export const keepTodayLabel = (figures: FiledFigures, money: FiledMoney): string =>
  keepTodayText(netTexts(figures, money).join(', '));

/** Whether keeping `now` would change what is kept. */
export function figuresDiffer(kept: FiledFigures | null, now: FiledFigures): boolean {
  if (kept?.length !== now.length) return true;
  return now.some((figure) => {
    const before = figureIn(kept, figure.currency);
    return (
      !kept.includes(before) ||
      before.collected !== figure.collected ||
      before.paid !== figure.paid ||
      before.income !== figure.income ||
      before.expenses !== figure.expenses
    );
  });
}
